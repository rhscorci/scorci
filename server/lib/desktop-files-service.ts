import "server-only"

import { eq } from "drizzle-orm"

import { db } from "@/server/db"
import { desktop } from "@/server/db/schema"
import { env } from "@/server/env"
import {
  EXIT_TOO_LARGE,
  type FileEntry,
  LINK_TTL_SECONDS,
  MAX_TRANSFER_BYTES,
  displayPath,
  exitMessage,
  listCommand,
  parseList,
  parseRead,
  readCommand,
  resolveDesktopPath,
  signFileLink,
  writeCommand,
} from "@/server/lib/desktop-files"
import { getDesktopRuntime } from "@/server/lib/desktop-runtime"
import { recordAuditEvent } from "@/server/routes/desktop/service"

/** Runtime calls throw when the VM is unreachable; turn that into a clean 502. */
async function runIn(
  sandboxId: string,
  command: string,
  options: { timeoutMs: number; stdin?: string }
): Promise<{ stdout: string; exitCode: number } | null> {
  try {
    return await getDesktopRuntime().run(sandboxId, command, options)
  } catch {
    return null
  }
}

const UNREACHABLE = {
  ok: false,
  status: 502,
  message: "The desktop did not respond. Try again in a moment.",
} as const

export type FilesError = {
  ok: false
  status: 400 | 404 | 409 | 413 | 502 | 503
  message: string
}

type Running = { ok: true; desktopId: string; sandboxId: string }

async function runningDesktop(userId: string): Promise<Running | FilesError> {
  const runtime = getDesktopRuntime()
  if (!runtime.isConfigured()) {
    return { ok: false, status: 503, message: runtime.notConfigured.message }
  }
  const [row] = await db
    .select()
    .from(desktop)
    .where(eq(desktop.userId, userId))
    .limit(1)
  if (!row)
    return { ok: false, status: 404, message: "You do not have a desktop yet." }
  if (row.status !== "running" || !row.sandboxId) {
    return {
      ok: false,
      status: 409,
      message: "Start your desktop to move files in or out.",
    }
  }
  return { ok: true, desktopId: row.id, sandboxId: row.sandboxId }
}

function checkPath(input: string): { ok: true; path: string } | FilesError {
  const checked = resolveDesktopPath(input)
  return checked.ok
    ? checked
    : { ok: false, status: 400, message: checked.message }
}

export async function listDesktopFiles(
  userId: string,
  dir: string
): Promise<{ ok: true; dir: string; entries: FileEntry[] } | FilesError> {
  const path = checkPath(dir)
  if (!path.ok) return path
  const target = await runningDesktop(userId)
  if (!target.ok) return target
  const result = await runIn(target.sandboxId, listCommand(path.path), {
    timeoutMs: 15_000,
  })
  if (!result) return UNREACHABLE
  if (result.exitCode !== 0) {
    return {
      ok: false,
      status: 404,
      message: exitMessage(result.exitCode, path.path),
    }
  }
  return {
    ok: true,
    dir: displayPath(path.path),
    entries: parseList(result.stdout),
  }
}

export async function readDesktopFile(
  userId: string,
  input: string,
  options: { maxBytes?: number; actor: "agent" | "human"; tool: string }
): Promise<
  | { ok: true; path: string; name: string; bytes: Buffer; desktopId: string }
  | FilesError
> {
  const path = checkPath(input)
  if (!path.ok) return path
  const target = await runningDesktop(userId)
  if (!target.ok) return target
  const max = options.maxBytes ?? MAX_TRANSFER_BYTES
  const result = await runIn(target.sandboxId, readCommand(path.path, max), {
    timeoutMs: 60_000,
  })
  if (!result) return UNREACHABLE
  if (result.exitCode !== 0) {
    const size = Number(result.stdout.trim()) || undefined
    const message = exitMessage(result.exitCode, path.path, size)
    await recordAuditEvent({
      desktopId: target.desktopId,
      userId,
      actor: options.actor,
      tool: options.tool,
      summary: `download ${displayPath(path.path)}: ${message}`,
      status: "error",
    })
    return {
      ok: false,
      status: result.exitCode === EXIT_TOO_LARGE ? 413 : 404,
      message,
    }
  }
  const { bytes } = parseRead(result.stdout)
  await recordAuditEvent({
    desktopId: target.desktopId,
    userId,
    actor: options.actor,
    tool: options.tool,
    summary: `download ${displayPath(path.path)} (${bytes.length} bytes)`,
  })
  return {
    ok: true,
    path: path.path,
    name: path.path.split("/").pop() ?? "file",
    bytes,
    desktopId: target.desktopId,
  }
}

export async function writeDesktopFile(
  userId: string,
  input: string,
  bytes: Buffer,
  options: { overwrite: boolean; actor: "agent" | "human"; tool: string }
): Promise<{ ok: true; path: string; size: number } | FilesError> {
  if (bytes.length > MAX_TRANSFER_BYTES) {
    return {
      ok: false,
      status: 413,
      message: "Files up to 8 MB can be uploaded.",
    }
  }
  const path = checkPath(input)
  if (!path.ok) return path
  const target = await runningDesktop(userId)
  if (!target.ok) return target
  const result = await runIn(
    target.sandboxId,
    writeCommand(path.path, options.overwrite),
    {
      timeoutMs: 60_000,
      stdin: bytes.toString("base64"),
    }
  )
  if (!result) return UNREACHABLE
  if (result.exitCode !== 0) {
    const message = exitMessage(result.exitCode, path.path)
    await recordAuditEvent({
      desktopId: target.desktopId,
      userId,
      actor: options.actor,
      tool: options.tool,
      summary: `upload ${displayPath(path.path)}: ${message}`,
      status: "error",
    })
    return { ok: false, status: result.exitCode === 6 ? 409 : 400, message }
  }
  await recordAuditEvent({
    desktopId: target.desktopId,
    userId,
    actor: options.actor,
    tool: options.tool,
    summary: `upload ${displayPath(path.path)} (${bytes.length} bytes)`,
  })
  return { ok: true, path: displayPath(path.path), size: bytes.length }
}

export function fileLinkFor(
  userId: string,
  path: string
): { url: string; expiresAt: string } {
  const exp = Math.floor(Date.now() / 1000) + LINK_TTL_SECONDS
  const token = signFileLink(env.BETTER_AUTH_SECRET, { userId, path, exp })
  const url = new URL("/api/files/link", env.BETTER_AUTH_URL)
  url.searchParams.set("token", token)
  return { url: url.toString(), expiresAt: new Date(exp * 1000).toISOString() }
}
