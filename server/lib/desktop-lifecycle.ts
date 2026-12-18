import type { ObservedSandbox } from "@/server/lib/desktop-runtime/types"
import type { DesktopStatus } from "@/server/routes/desktop/model"

export type ReconciledDesktopStatus = DesktopStatus | "pausing"

export type MemoryReleaseStep = "stop" | "resume-then-stop" | "none"

export function parseMemAvailableMib(meminfo: string): number | null {
  const match = meminfo.match(/^MemAvailable:\s+(\d+)\s+kB$/m)
  if (!match) return null
  const kib = Number(match[1])
  if (!Number.isFinite(kib)) return null
  return Math.floor(kib / 1024)
}

export function admitRunningDesktop(input: {
  alreadyRunning: boolean
  otherLive: number
  cap: number
  memAvailableMib: number | null
  vmMemoryMib: number
  headroomMib: number
}): { ok: true } | { ok: false; message: string } {
  if (input.alreadyRunning) return { ok: true }
  if (input.cap > 0 && input.otherLive >= input.cap) {
    return {
      ok: false,
      message: `This host is already running ${input.cap} desktops. Pause one, then try again.`,
    }
  }
  if (
    input.headroomMib > 0 &&
    input.memAvailableMib !== null &&
    input.memAvailableMib < input.vmMemoryMib + input.headroomMib
  ) {
    const need = input.vmMemoryMib + input.headroomMib
    return {
      ok: false,
      message: `Not enough free memory to start a desktop. Need ${need} MiB free, and ${input.memAvailableMib} MiB is available.`,
    }
  }
  return { ok: true }
}

export function desktopIsIdle(
  lastActiveAt: Date | null,
  now: Date,
  idleMs: number
): boolean {
  if (idleMs <= 0) return false
  if (!lastActiveAt) return true
  return now.getTime() - lastActiveAt.getTime() >= idleMs
}

export function activityTouchesDesktop(
  actor: "agent" | "human" | "system"
): boolean {
  return actor === "agent" || actor === "human"
}

export function memoryReleaseSteps(
  observed: ObservedSandbox
): MemoryReleaseStep {
  if (observed === "running") return "stop"
  if (observed === "paused") return "resume-then-stop"
  if (observed === "crashed") return "stop"
  return "none"
}

export function pauseWasRequested(dbStatus: string): boolean {
  return dbStatus === "paused" || dbStatus === "pausing"
}

/** Reconcile only reads the runtime. Idle pause is the path that stops a VM. */
export function shouldStopDuringReconcile(
  _observed: ObservedSandbox | null,
  _runtimeKind: string
): boolean {
  return false
}

export function reconcileDesktopStatus(input: {
  dbStatus: string
  hasSandboxId: boolean
  observed: ObservedSandbox | null
}): { status: ReconciledDesktopStatus; clearVnc: boolean } {
  if (!input.hasSandboxId) {
    if (
      input.dbStatus === "running" ||
      input.dbStatus === "paused" ||
      input.dbStatus === "pausing" ||
      input.dbStatus === "starting"
    ) {
      return { status: "error", clearVnc: true }
    }
    if (input.dbStatus === "error") return { status: "error", clearVnc: true }
    return { status: "stopped", clearVnc: true }
  }

  const observed = input.observed ?? "missing"
  if (observed === "running") {
    if (input.dbStatus === "pausing") {
      return { status: "pausing", clearVnc: true }
    }
    return { status: "running", clearVnc: false }
  }
  if (observed === "paused" || observed === "stopped") {
    return { status: "paused", clearVnc: true }
  }
  if (observed === "crashed" && pauseWasRequested(input.dbStatus)) {
    return { status: "paused", clearVnc: true }
  }
  return { status: "error", clearVnc: true }
}
