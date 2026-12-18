export const DESKTOP_RUNTIMES = ["e2b", "microsandbox"] as const
export type DesktopRuntimeKind = (typeof DESKTOP_RUNTIMES)[number]

export type DesktopSandboxRef = { sandboxId: string; domain?: string }
export type DesktopSandboxState = "running" | "paused"
export type ObservedSandbox =
  | "running"
  | "paused"
  | "stopped"
  | "crashed"
  | "missing"
export type DesktopCommandResult = {
  stdout: string
  stderr: string
  exitCode: number
}

export class DesktopRuntimeError extends Error {
  readonly status: number
  readonly code: string

  constructor(message: string, status = 502, code = "DESKTOP_RUNTIME_ERROR") {
    super(message)
    this.name = "DesktopRuntimeError"
    this.status = status
    this.code = code
  }
}

export function parseDesktopRuntime(
  raw: string | undefined
): DesktopRuntimeKind {
  const trimmed = (raw ?? "").trim()
  if (!trimmed || trimmed === "microsandbox") {
    return "microsandbox"
  }
  if (trimmed === "e2b") {
    return "e2b"
  }
  throw new DesktopRuntimeError(
    `Unknown desktop runtime: ${trimmed}`,
    500,
    "DESKTOP_RUNTIME_UNKNOWN"
  )
}

export type DesktopRuntime = {
  readonly kind: DesktopRuntimeKind
  isConfigured(): boolean
  readonly notConfigured: { status: 503; code: string; message: string }
  create(input: {
    templateId: string
    userId: string
    timeoutSeconds?: number
  }): Promise<DesktopSandboxRef>
  get(
    sandboxId: string
  ): Promise<{ sandboxId: string; state: DesktopSandboxState } | null>
  observe(sandboxId: string): Promise<ObservedSandbox>
  resume(sandboxId: string, timeoutSeconds?: number): Promise<DesktopSandboxRef>
  pause(sandboxId: string): Promise<void>
  kill(sandboxId: string): Promise<void>
  vncUrl(
    sandboxId: string,
    domain?: string,
    options?: { viewOnly?: boolean }
  ): string | null
  snapshot(
    sandboxId: string,
    options?: { name?: string; mode?: "full" | "filesystem" }
  ): Promise<{ snapshotId: string; names: string[] }>
  deleteSnapshot(snapshotId: string): Promise<boolean>
  run(
    sandboxId: string,
    command: string,
    options?: {
      timeoutMs?: number
      stdin?: string
      envs?: Record<string, string>
    }
  ): Promise<DesktopCommandResult>
  readFile(sandboxId: string, path: string): Promise<string>
  writeFile(sandboxId: string, path: string, content: string): Promise<void>
  screenshot(sandboxId: string): Promise<string>
}
