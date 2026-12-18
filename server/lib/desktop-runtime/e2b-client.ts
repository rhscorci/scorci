import { randomUUID } from "node:crypto"
import "server-only"

import { CommandExitError, Sandbox } from "e2b"

import { env } from "@/server/env"

import {
  buildSandboxPortUrl,
  cloudSandboxDomain,
  e2bVncUrl,
} from "./e2b-vnc-url"

export class E2BError extends Error {
  status: number
  code: string

  constructor(message: string, status = 502, code = "E2B_ERROR") {
    super(message)
    this.name = "E2BError"
    this.status = status
    this.code = code
  }
}

export function isE2BConfigured(): boolean {
  return Boolean(env.E2B_API_URL.trim() && env.E2B_API_KEY.trim())
}

function baseApiUrl(): string {
  const raw = env.E2B_API_URL.trim().replace(/\/$/, "")
  if (!raw) {
    throw new E2BError(
      "E2B_API_URL is not configured",
      503,
      "E2B_NOT_CONFIGURED"
    )
  }
  return raw
}

function apiHeaders(): Record<string, string> {
  const key = env.E2B_API_KEY.trim()
  if (!key) {
    throw new E2BError(
      "E2B_API_KEY is not configured",
      503,
      "E2B_NOT_CONFIGURED"
    )
  }
  return {
    "Content-Type": "application/json",
    "X-API-KEY": key,
  }
}

async function parseErrorMessage(response: Response): Promise<string> {
  const text = await response.text().catch(() => "")
  if (!text) return `E2B API responded with HTTP ${response.status}`
  try {
    const json = JSON.parse(text) as { message?: string; error?: string }
    return json.message || json.error || text
  } catch {
    return text
  }
}

type RawSandboxPayload = {
  sandboxID?: string
  sandboxId?: string
  domain?: string
  state?: string
}

function extractSandboxId(payload: RawSandboxPayload): string {
  const id = payload.sandboxID || payload.sandboxId
  if (!id) {
    throw new E2BError(
      "E2B API response missing sandboxID",
      502,
      "E2B_INVALID_RESPONSE"
    )
  }
  return id
}

type RawSnapshotPayload = {
  snapshotID?: string
  snapshotId?: string
  names?: string[]
}

function buildAgentHostname(userId: string): string {
  const sanitized = userId
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
  const suffix = sanitized || "default"
  return `agent-user-${suffix}`.slice(0, 63).replace(/-+$/, "")
}

async function setSandboxHostname(
  sandboxId: string,
  userId: string
): Promise<void> {
  const nextHost = buildAgentHostname(userId)
  try {
    const sandbox = await connectSandbox(sandboxId)
    await sandbox.commands.run(
      `hostname ${nextHost} && printf '%s\\n' ${nextHost} > /etc/hostname && (grep -q '^127\\.0\\.1\\.1' /etc/hosts && sed -i 's/^127\\.0\\.1\\.1.*/127.0.1.1\\t${nextHost}/' /etc/hosts || printf '127.0.1.1\\t%s\\n' ${nextHost} >> /etc/hosts)`,
      { user: "root", timeoutMs: 10_000 }
    )
  } catch (error) {
    console.warn(
      `Failed to set hostname ${nextHost} for sandbox ${sandboxId}:`,
      error
    )
  }
}

export async function createSandbox(options: {
  templateId: string
  userId: string
  timeoutSeconds?: number
}): Promise<{ sandboxId: string; domain?: string }> {
  const response = await fetch(`${baseApiUrl()}/sandboxes`, {
    method: "POST",
    headers: apiHeaders(),
    body: JSON.stringify({
      templateID: options.templateId,
      timeout: options.timeoutSeconds ?? 3600,
      autoPause: true,
      metadata: {
        userId: options.userId,
        product: "scorci",
      },
    }),
  })

  if (!response.ok) {
    throw new E2BError(
      await parseErrorMessage(response),
      response.status >= 500 ? 502 : response.status,
      "E2B_CREATE_FAILED"
    )
  }

  const payload = (await response.json()) as RawSandboxPayload
  const sandboxId = extractSandboxId(payload)
  await setSandboxHostname(sandboxId, options.userId)
  return {
    sandboxId,
    domain: payload.domain,
  }
}

export async function getSandbox(
  sandboxId: string
): Promise<{ sandboxId: string; state: "running" | "paused" } | null> {
  const response = await fetch(
    `${baseApiUrl()}/sandboxes/${encodeURIComponent(sandboxId)}`,
    {
      method: "GET",
      headers: apiHeaders(),
    }
  )

  if (response.status === 404) {
    return null
  }

  if (!response.ok) {
    throw new E2BError(
      await parseErrorMessage(response),
      response.status >= 500 ? 502 : response.status,
      "E2B_GET_FAILED"
    )
  }

  const payload = (await response.json()) as RawSandboxPayload
  return {
    sandboxId: extractSandboxId(payload),
    state: payload.state === "paused" ? "paused" : "running",
  }
}

export async function resumeSandbox(
  sandboxId: string,
  timeoutSeconds = 3600
): Promise<{ sandboxId: string; domain?: string }> {
  const response = await fetch(
    `${baseApiUrl()}/sandboxes/${encodeURIComponent(sandboxId)}/resume`,
    {
      method: "POST",
      headers: apiHeaders(),
      body: JSON.stringify({ timeout: timeoutSeconds }),
    }
  )

  if (!response.ok) {
    throw new E2BError(
      await parseErrorMessage(response),
      response.status >= 500 ? 502 : response.status,
      "E2B_RESUME_FAILED"
    )
  }

  const payload = (await response.json()) as RawSandboxPayload
  return {
    sandboxId: extractSandboxId(payload),
    domain: payload.domain,
  }
}

export async function pauseSandbox(sandboxId: string): Promise<void> {
  const response = await fetch(
    `${baseApiUrl()}/sandboxes/${encodeURIComponent(sandboxId)}/pause`,
    {
      method: "POST",
      headers: apiHeaders(),
    }
  )

  if (!response.ok) {
    throw new E2BError(
      await parseErrorMessage(response),
      response.status >= 500 ? 502 : response.status,
      "E2B_PAUSE_FAILED"
    )
  }
}

export function buildVncUrl(
  sandboxId: string,
  domain?: string,
  options?: { viewOnly?: boolean }
): string | null {
  return e2bVncUrl(
    sandboxId,
    domain || cloudSandboxDomain(env.E2B_API_URL),
    env.E2B_SANDBOX_URL,
    options
  )
}

export async function createSandboxSnapshot(
  sandboxId: string,
  options?: { name?: string; mode?: "full" | "filesystem" }
): Promise<{ snapshotId: string; names: string[] }> {
  const response = await fetch(
    `${baseApiUrl()}/sandboxes/${encodeURIComponent(sandboxId)}/snapshots`,
    {
      method: "POST",
      headers: apiHeaders(),
      body: JSON.stringify({
        ...(options?.name ? { name: options.name } : {}),
        memory: options?.mode !== "filesystem",
      }),
    }
  )

  if (!response.ok) {
    throw new E2BError(
      await parseErrorMessage(response),
      response.status >= 500 ? 502 : response.status,
      "E2B_SNAPSHOT_FAILED"
    )
  }

  const payload = (await response.json()) as RawSnapshotPayload
  const snapshotId = payload.snapshotID || payload.snapshotId
  if (!snapshotId) {
    throw new E2BError(
      "E2B API response missing snapshotID",
      502,
      "E2B_INVALID_RESPONSE"
    )
  }
  return {
    snapshotId,
    names: Array.isArray(payload.names) ? payload.names : [snapshotId],
  }
}

export async function deleteSandboxSnapshot(
  snapshotId: string
): Promise<boolean> {
  const response = await fetch(
    `${baseApiUrl()}/templates/${encodeURIComponent(snapshotId)}`,
    {
      method: "DELETE",
      headers: apiHeaders(),
    }
  )

  if (response.status === 404) {
    return false
  }

  if (!response.ok) {
    throw new E2BError(
      await parseErrorMessage(response),
      response.status >= 500 ? 502 : response.status,
      "E2B_SNAPSHOT_DELETE_FAILED"
    )
  }

  return true
}

export async function killSandbox(sandboxId: string): Promise<void> {
  const response = await fetch(
    `${baseApiUrl()}/sandboxes/${encodeURIComponent(sandboxId)}`,
    {
      method: "DELETE",
      headers: apiHeaders(),
    }
  )

  if (response.status === 404) {
    return
  }

  if (!response.ok) {
    throw new E2BError(
      await parseErrorMessage(response),
      response.status >= 500 ? 502 : response.status,
      "E2B_KILL_FAILED"
    )
  }
}

async function connectSandbox(sandboxId: string): Promise<Sandbox> {
  const apiUrl = env.E2B_API_URL.trim().replace(/\/$/, "")
  const sandboxUrl = env.E2B_SANDBOX_URL.trim().replace(/\/$/, "")
  const apiKey = env.E2B_API_KEY.trim()

  if (!apiKey || !apiUrl) {
    throw new E2BError(
      "E2B runtime is not configured",
      503,
      "E2B_NOT_CONFIGURED"
    )
  }

  let resolvedSandboxUrl = sandboxUrl
  if (sandboxUrl) {
    try {
      resolvedSandboxUrl = buildSandboxPortUrl(sandboxId, 49983, sandboxUrl)
    } catch {
      resolvedSandboxUrl = sandboxUrl
    }
  }

  return Sandbox.connect(sandboxId, {
    apiKey,
    apiUrl,
    ...(resolvedSandboxUrl ? { sandboxUrl: resolvedSandboxUrl } : {}),
  })
}

export type VncUpstream = {
  httpBase: string
  wsUrl: string
  headers: Record<string, string>
}

const vncUpstreamCache = new Map<string, { value: VncUpstream; at: number }>()
const VNC_UPSTREAM_TTL_MS = 5 * 60_000

/**
 * Where the server reaches a running sandbox's noVNC (port 6080). E2B keeps
 * sandbox traffic private, so every request carries the traffic access token;
 * browsers never see it because the display is proxied through /api/desktop/vnc.
 */
export async function e2bVncUpstream(sandboxId: string): Promise<VncUpstream> {
  const cached = vncUpstreamCache.get(sandboxId)
  if (cached && Date.now() - cached.at < VNC_UPSTREAM_TTL_MS)
    return cached.value
  const sandbox = await connectSandbox(sandboxId)
  const override = env.E2B_SANDBOX_URL.trim().replace(/\/$/, "")
  const httpBase = override
    ? buildSandboxPortUrl(sandboxId, 6080, override)
    : `https://${sandbox.getHost(6080)}`
  const token = (sandbox as unknown as { trafficAccessToken?: string })
    .trafficAccessToken
  const value: VncUpstream = {
    httpBase: httpBase.replace(/\/$/, ""),
    wsUrl: `${httpBase.replace(/\/$/, "").replace(/^http/, "ws")}/websockify`,
    headers: token ? { "e2b-traffic-access-token": token } : {},
  }
  vncUpstreamCache.set(sandboxId, { value, at: Date.now() })
  return value
}

function wrapWithDesktopSessionEnv(command: string): string {
  return [
    "if [ -f /tmp/scorci-session.env ]; then . /tmp/scorci-session.env; fi",
    "export MISE_YES=1",
    'export PATH="$HOME/.local/share/mise/shims:$HOME/.local/bin:$PATH"',
    command,
  ].join("\n")
}

export async function runSandboxCommand(
  sandboxId: string,
  command: string,
  options?: { timeoutMs?: number }
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const sandbox = await connectSandbox(sandboxId)
  try {
    const result = await sandbox.commands.run(
      wrapWithDesktopSessionEnv(command),
      {
        envs: { DISPLAY: ":99" },
        timeoutMs: options?.timeoutMs ?? 30_000,
      }
    )
    return {
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.exitCode,
    }
  } catch (error) {
    if (error instanceof CommandExitError) {
      return {
        stdout: error.stdout,
        stderr: error.stderr,
        exitCode: error.exitCode,
      }
    }
    throw error
  }
}

export async function runSandboxCommandWithStdin(
  sandboxId: string,
  command: string,
  stdin: string,
  options?: { timeoutMs?: number; envs?: Record<string, string> }
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const sandbox = await connectSandbox(sandboxId)
  // Streamed stdin on a background process never reports completion from the
  // bundled Next server, so the input goes in as a short-lived file that the
  // command reads and deletes before doing anything else.
  const inputPath = `/tmp/.scorci-in-${randomUUID()}`
  try {
    await sandbox.files.write(inputPath, stdin)
    const result = await sandbox.commands.run(
      `chmod 600 ${shellQuoteSingle(inputPath)}; ` +
        `{ cat ${shellQuoteSingle(inputPath)}; rm -f ${shellQuoteSingle(inputPath)}; } | (\n${wrapWithDesktopSessionEnv(command)}\n)`,
      {
        envs: { DISPLAY: ":99", ...options?.envs },
        timeoutMs: options?.timeoutMs ?? 30_000,
      }
    )
    return {
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.exitCode,
    }
  } catch (error) {
    if (error instanceof CommandExitError) {
      return {
        stdout: error.stdout,
        stderr: error.stderr,
        exitCode: error.exitCode,
      }
    }
    throw new Error("sandbox command failed")
  } finally {
    await sandbox.commands
      .run(`rm -f ${shellQuoteSingle(inputPath)}`, { timeoutMs: 10_000 })
      .catch(() => undefined)
  }
}

function shellQuoteSingle(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

export async function readSandboxFile(
  sandboxId: string,
  path: string
): Promise<string> {
  const sandbox = await connectSandbox(sandboxId)
  return sandbox.files.read(path)
}

export async function writeSandboxFile(
  sandboxId: string,
  path: string,
  content: string
): Promise<void> {
  const sandbox = await connectSandbox(sandboxId)
  await sandbox.files.write(path, content)
}

export async function captureSandboxScreenshot(
  sandboxId: string
): Promise<string> {
  const sandbox = await connectSandbox(sandboxId)
  await sandbox.commands.run("scrot -o /tmp/scorci-shot.png", {
    envs: { DISPLAY: ":99" },
    timeoutMs: 15_000,
  })
  const bytes = await sandbox.files.read("/tmp/scorci-shot.png", {
    format: "bytes",
  })
  return Buffer.from(bytes).toString("base64")
}
