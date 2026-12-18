import "server-only"

import { randomBytes, randomUUID } from "node:crypto"
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises"
import path from "node:path"
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  sql,
} from "drizzle-orm"

import { db } from "@/server/db"
import {
  desktopAuditLog,
  desktopRun,
  replayFrame,
  steerMessage,
} from "@/server/db/schema"
import { env } from "@/server/env"
import { emitDesktopEvent } from "@/server/lib/desktop-events"
import { getDesktopRuntime } from "@/server/lib/desktop-runtime"
import { resolveUserEntitlements } from "@/server/lib/entitlements"

/*
 * Replay + run report. A run is one working session of the main desktop or of a worker: it opens on the first
 * recorded tool call and closes on pause, stop, or after RUN_GAP_MS without steps. Every step keeps the tool, the
 * audit summary and a 960px JPEG of the screen taken right after the call.
 */

const RUN_GAP_MS = 30 * 60_000
const FRAME_CMD =
  "scrot -o /tmp/ks-frame.png >/dev/null 2>&1 && convert /tmp/ks-frame.png -resize 960x -strip -quality 58 /tmp/ks-frame.jpg && base64 -w0 /tmp/ks-frame.jpg"

/** Tools whose calls become replay steps (status/checkpoint/listing tools do not change the screen). */
export const FRAMED_TOOLS = new Set([
  "desktop_click",
  "desktop_type",
  "desktop_shell",
  "desktop_file",
  "desktop_browser",
  "desktop_ui",
  "desktop_secret",
  "desktop_screenshot",
  "request_human",
  "submit_code",
])

export type FrameDto = {
  id: string
  runId: string
  step: number
  tool: string
  summary: string
  status: string
  hasImage: boolean
  createdAt: string
}

export type RunDto = {
  id: string
  workerId: string | null
  title: string | null
  steps: number
  startedAt: string
  lastStepAt: string
  endedAt: string | null
  shared: boolean
}

type RunRow = typeof desktopRun.$inferSelect
type FrameRow = typeof replayFrame.$inferSelect

function runDto(row: RunRow): RunDto {
  return {
    id: row.id,
    workerId: row.workerId,
    title: row.title,
    steps: row.steps,
    startedAt: row.startedAt.toISOString(),
    lastStepAt: row.lastStepAt.toISOString(),
    endedAt: row.endedAt?.toISOString() ?? null,
    shared: Boolean(row.shareToken),
  }
}

function frameDto(row: FrameRow): FrameDto {
  return {
    id: row.id,
    runId: row.runId,
    step: row.step,
    tool: row.tool,
    summary: row.summary,
    status: row.status,
    hasImage: Boolean(row.file),
    createdAt: row.createdAt.toISOString(),
  }
}

function runDir(runId: string) {
  return path.resolve(env.REPLAY_DIR, runId)
}

const workerMatch = (workerId: string | null) =>
  workerId ? eq(desktopRun.workerId, workerId) : isNull(desktopRun.workerId)

/** The open run for this target, or a new one when none is open or the last step is too old. */
export async function currentRun(
  desktopId: string,
  userId: string,
  workerId: string | null
): Promise<RunRow> {
  const [open] = await db
    .select()
    .from(desktopRun)
    .where(
      and(
        eq(desktopRun.desktopId, desktopId),
        workerMatch(workerId),
        isNull(desktopRun.endedAt)
      )
    )
    .orderBy(desc(desktopRun.startedAt))
    .limit(1)
  if (open && Date.now() - open.lastStepAt.getTime() < RUN_GAP_MS) return open
  if (open)
    await db
      .update(desktopRun)
      .set({ endedAt: open.lastStepAt })
      .where(eq(desktopRun.id, open.id))
  const [created] = await db
    .insert(desktopRun)
    .values({ id: randomUUID(), desktopId, userId, workerId })
    .returning()
  return created
}

/** Close the open run(s) of a target, e.g. when the desktop pauses or a worker stops. */
export async function endRuns(desktopId: string, workerId?: string | null) {
  const where =
    workerId === undefined
      ? and(eq(desktopRun.desktopId, desktopId), isNull(desktopRun.endedAt))
      : and(
          eq(desktopRun.desktopId, desktopId),
          workerMatch(workerId),
          isNull(desktopRun.endedAt)
        )
  await db.update(desktopRun).set({ endedAt: new Date() }).where(where)
}

/* Steps of one target are recorded in order; run_report waits for the ones still being written. */
const pending = new Map<string, Promise<void>>()

export function recordFrame(
  input: Parameters<typeof writeFrame>[0]
): Promise<void> {
  const key = `${input.desktopId}:${input.workerId ?? "main"}`
  const next = (pending.get(key) ?? Promise.resolve()).then(() =>
    writeFrame(input)
  )
  pending.set(key, next)
  void next.finally(() => {
    if (pending.get(key) === next) pending.delete(key)
  })
  return next
}

/** Wait until every step already handed to recordFrame for this desktop is stored. */
export async function flushFrames(desktopId: string): Promise<void> {
  const waits = [...pending.entries()]
    .filter(([k]) => k.startsWith(`${desktopId}:`))
    .map(([, p]) => p)
  await Promise.all(waits)
}

/** Record one step: bump the run's step counter, grab a frame from the sandbox, store both. Never throws. */
async function writeFrame(input: {
  desktopId: string
  sandboxId: string
  workerId: string | null
  userId: string
  tool: string
  summary: string
  status: string
}): Promise<void> {
  try {
    const run = await currentRun(input.desktopId, input.userId, input.workerId)
    const [bumped] = await db
      .update(desktopRun)
      .set({ steps: sql`${desktopRun.steps} + 1`, lastStepAt: new Date() })
      .where(eq(desktopRun.id, run.id))
      .returning({ steps: desktopRun.steps })
    const step = bumped.steps

    let file: string | null = null
    let bytes = 0
    try {
      const shot = await getDesktopRuntime().run(input.sandboxId, FRAME_CMD, {
        timeoutMs: 15_000,
        envs: { DISPLAY: ":99" },
      })
      const b64 = shot.exitCode === 0 ? shot.stdout.trim() : ""
      if (b64.length > 100) {
        const buf = Buffer.from(b64, "base64")
        file = `${String(step).padStart(5, "0")}.jpg`
        await mkdir(runDir(run.id), { recursive: true })
        await writeFile(path.join(runDir(run.id), file), buf)
        bytes = buf.length
      }
    } catch {
      file = null
    }

    const [row] = await db
      .insert(replayFrame)
      .values({
        id: randomUUID(),
        runId: run.id,
        step,
        tool: input.tool,
        summary: input.summary.slice(0, 400),
        status: input.status,
        file,
        bytes,
      })
      .returning()
    emitDesktopEvent({
      type: "frame",
      desktopId: input.desktopId,
      frame: frameDto(row),
    })
  } catch (error) {
    console.error(
      `[replay] frame failed: ${error instanceof Error ? error.message : "unknown"}`
    )
  }
}

export async function listRuns(
  desktopId: string,
  limit = 20
): Promise<RunDto[]> {
  const rows = await db
    .select()
    .from(desktopRun)
    .where(eq(desktopRun.desktopId, desktopId))
    .orderBy(desc(desktopRun.startedAt))
    .limit(limit)
  return rows.map(runDto)
}

export async function getRunRow(runId: string) {
  const [row] = await db
    .select()
    .from(desktopRun)
    .where(eq(desktopRun.id, runId))
    .limit(1)
  return row ?? null
}

export async function getRunByShareToken(token: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null
  const [row] = await db
    .select()
    .from(desktopRun)
    .where(eq(desktopRun.shareToken, token))
    .limit(1)
  return row ?? null
}

export type RunReport = {
  run: RunDto
  frames: FrameDto[]
  stats: {
    durationSeconds: number
    steps: number
    errors: number
    blocked: number
    byTool: Record<string, number>
    humanTakeovers: number
    helpRequests: number
    steerNotes: number
    filesWritten: string[]
    pagesVisited: string[]
  }
}

/** Everything about one run: its steps with frames, and counts drawn from the audit log over the same window. */
export async function buildRunReport(run: RunRow): Promise<RunReport> {
  const frames = await db
    .select()
    .from(replayFrame)
    .where(eq(replayFrame.runId, run.id))
    .orderBy(asc(replayFrame.step))
  const end = run.endedAt ?? run.lastStepAt
  const audit = await db
    .select({ tool: desktopAuditLog.tool, summary: desktopAuditLog.summary })
    .from(desktopAuditLog)
    .where(
      and(
        eq(desktopAuditLog.desktopId, run.desktopId),
        gte(desktopAuditLog.createdAt, run.startedAt),
        lte(desktopAuditLog.createdAt, new Date(end.getTime() + 1000))
      )
    )
  const notes = await db
    .select({ id: steerMessage.id })
    .from(steerMessage)
    .where(
      and(
        eq(steerMessage.desktopId, run.desktopId),
        run.workerId
          ? eq(steerMessage.workerId, run.workerId)
          : isNull(steerMessage.workerId),
        gte(steerMessage.createdAt, run.startedAt),
        lte(steerMessage.createdAt, new Date(end.getTime() + 1000))
      )
    )

  const byTool: Record<string, number> = {}
  const files = new Set<string>()
  const pages = new Set<string>()
  for (const f of frames) {
    byTool[f.tool] = (byTool[f.tool] ?? 0) + 1
    if (f.tool === "desktop_file" && /write|upload|saved/i.test(f.summary)) {
      const m = f.summary.match(/(\/[\w./ -]+)/)
      if (m) files.add(m[1].trim())
    }
    for (const m of f.summary.matchAll(/https?:\/\/[^\s"')]+/g)) {
      try {
        pages.add(new URL(m[0]).host)
      } catch {
        /* not a url */
      }
    }
  }
  return {
    run: runDto(run),
    frames: frames.map(frameDto),
    stats: {
      durationSeconds: Math.max(
        0,
        Math.round((end.getTime() - run.startedAt.getTime()) / 1000)
      ),
      steps: frames.length,
      errors: frames.filter((f) => f.status === "error").length,
      blocked: frames.filter((f) => f.status === "blocked").length,
      byTool,
      humanTakeovers: audit.filter((a) => a.tool === "human.takeover").length,
      helpRequests: audit.filter((a) => a.tool === "request_human").length,
      steerNotes: notes.length,
      filesWritten: [...files].slice(0, 20),
      pagesVisited: [...pages].slice(0, 20),
    },
  }
}

/** Plain-text report the agent can hand back to its user. */
export function reportText(
  report: RunReport,
  shareUrl?: string | null
): string {
  const s = report.stats
  const mins = Math.floor(s.durationSeconds / 60)
  const secs = s.durationSeconds % 60
  const tools = Object.entries(s.byTool)
    .sort((a, b) => b[1] - a[1])
    .map(([t, n]) => `${t} ×${n}`)
    .join(", ")
  const last = report.frames
    .slice(-8)
    .map(
      (f) =>
        `  ${f.step}. ${f.tool}: ${f.summary}${f.status !== "ok" ? ` [${f.status}]` : ""}`
    )
  return [
    `Run ${report.run.id.slice(0, 8)}${report.run.title ? ` "${report.run.title}"` : ""}${report.run.workerId ? ` on worker ${report.run.workerId.slice(0, 8)}` : ""}`,
    `Duration ${mins}m ${secs}s · ${s.steps} steps · ${s.errors} errors · ${s.blocked} blocked`,
    tools ? `Tools: ${tools}` : "Tools: none yet",
    s.pagesVisited.length ? `Sites: ${s.pagesVisited.join(", ")}` : "",
    s.filesWritten.length ? `Files written: ${s.filesWritten.join(", ")}` : "",
    `Human: ${s.humanTakeovers} takeovers, ${s.helpRequests} help requests, ${s.steerNotes} steer notes`,
    last.length ? `Last steps:\n${last.join("\n")}` : "",
    shareUrl ? `Replay: ${shareUrl}` : "",
  ]
    .filter(Boolean)
    .join("\n")
}

export async function setRunTitle(runId: string, title: string) {
  await db
    .update(desktopRun)
    .set({ title: title.trim().slice(0, 120) || null })
    .where(eq(desktopRun.id, runId))
}

export async function shareRun(
  runId: string,
  on: boolean
): Promise<string | null> {
  const token = on ? randomBytes(18).toString("base64url") : null
  const [row] = await db
    .update(desktopRun)
    .set({ shareToken: token })
    .where(eq(desktopRun.id, runId))
    .returning()
  return row?.shareToken ?? null
}

export async function readFrameImage(
  runId: string,
  frameId: string
): Promise<Buffer | null> {
  const [row] = await db
    .select()
    .from(replayFrame)
    .where(and(eq(replayFrame.id, frameId), eq(replayFrame.runId, runId)))
    .limit(1)
  if (!row?.file || !/^\d{5}\.jpg$/.test(row.file)) return null
  try {
    return await readFile(path.join(runDir(runId), row.file))
  } catch {
    return null
  }
}

export async function deleteRun(runId: string) {
  await db.delete(desktopRun).where(eq(desktopRun.id, runId))
  await rm(runDir(runId), { recursive: true, force: true })
}

/** Drop runs older than each owner's plan keeps them (3 days Free, 14 Personal, 30 Team). */
let lastPrune = 0
export async function pruneReplays(): Promise<number> {
  if (Date.now() - lastPrune < 3_600_000) return 0
  lastPrune = Date.now()
  const oldest = new Date(Date.now() - 3 * 86_400_000)
  const candidates = await db
    .select({
      id: desktopRun.id,
      userId: desktopRun.userId,
      startedAt: desktopRun.startedAt,
    })
    .from(desktopRun)
    .where(lt(desktopRun.startedAt, oldest))
    .limit(500)
  const keepDays = new Map<string, number>()
  let removed = 0
  for (const run of candidates) {
    if (!keepDays.has(run.userId)) {
      const ent = await resolveUserEntitlements(run.userId).catch(() => null)
      keepDays.set(run.userId, ent?.limits.replayRetentionDays ?? 3)
    }
    const days = keepDays.get(run.userId) ?? 3
    if (Date.now() - run.startedAt.getTime() > days * 86_400_000) {
      await deleteRun(run.id)
      removed++
    }
  }
  removed += await pruneOrphanDirs()
  return removed
}

/**
 * Folders whose run row is gone (the account or desktop was deleted, which drops
 * the rows by cascade) would otherwise keep their pictures on disk forever.
 */
async function pruneOrphanDirs(): Promise<number> {
  const names = await readdir(env.REPLAY_DIR).catch(() => [] as string[])
  const ids = names.filter((n) => /^[0-9a-f-]{36}$/.test(n))
  if (ids.length === 0) return 0
  const known = new Set<string>()
  for (let i = 0; i < ids.length; i += 200) {
    const rows = await db
      .select({ id: desktopRun.id })
      .from(desktopRun)
      .where(inArray(desktopRun.id, ids.slice(i, i + 200)))
    for (const r of rows) known.add(r.id)
  }
  let removed = 0
  for (const id of ids) {
    if (known.has(id)) continue
    // Leave a folder alone while its run may still be inserting its first row.
    const info = await stat(runDir(id)).catch(() => null)
    if (info && Date.now() - info.mtimeMs < 3_600_000) continue
    await rm(runDir(id), { recursive: true, force: true })
    removed++
  }
  return removed
}
