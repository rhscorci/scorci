import {
  ExecFailedError,
  ImageNotFoundError,
  Checkpoint,
  Sandbox,
  SandboxNotFoundError,
  SnapshotNotFoundError,
} from "microsandbox"

import {
  microsandboxName,
  microsandboxVncPort,
  microsandboxVncUrl,
} from "./microsandbox-address"
import { memoryReleaseSteps } from "../desktop-lifecycle"
import {
  DesktopRuntimeError,
  type DesktopRuntime,
  type ObservedSandbox,
} from "./types"

const ROOT_DISK_MIB = 8192
const DESKTOP_ENTRY = "/usr/local/bin/start-desktop.sh"
const NOT_CONFIGURED = {
  status: 503 as const,
  code: "MSB_NOT_CONFIGURED",
  message:
    "Microsandbox desktop image is not set. Set MICROSANDBOX_DESKTOP_IMAGE and run the app container with --device /dev/kvm.",
}

export type MicrosandboxDesktopConfig = {
  image: string
  memoryMib: number
  cpus: number
  vncHost: string
  vncBind: string
}

function fail(error: unknown, code: string): never {
  if (error instanceof DesktopRuntimeError) throw error
  const message =
    error instanceof Error ? error.message : "Microsandbox request failed"
  throw new DesktopRuntimeError(message, 502, code)
}

function commandScript(command: string): string {
  return [
    "if [ -f /tmp/scorci-session.env ]; then . /tmp/scorci-session.env; fi",
    'export DISPLAY="${DISPLAY:-:99}"',
    'export HOME="${HOME:-/home/agent}"',
    "export MISE_YES=1",
    'export PATH="${MISE_DATA_DIR:-$HOME/.local/share/mise}/shims:$HOME/.local/bin:$PATH"',
    command,
  ].join("\n")
}

async function outputOf(
  sandbox: Sandbox,
  command: string,
  options?: {
    timeoutMs?: number
    stdin?: string
    envs?: Record<string, string>
  }
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const timeoutMs = options?.timeoutMs ?? 30_000
  try {
    const output = await sandbox.execWith("bash", (builder) => {
      let next = builder
        .args(["-lc", commandScript(command)])
        .envs({ DISPLAY: ":99", ...options?.envs })
        .timeoutMilliseconds(timeoutMs)
      if (options?.stdin !== undefined) {
        next = next.stdinBytes(Buffer.from(options.stdin, "utf8"))
      }
      return next
    })
    return {
      stdout: output.stdout(),
      stderr: output.stderr(),
      exitCode: output.code,
    }
  } catch (error) {
    if (error instanceof ExecFailedError) {
      return {
        stdout: "",
        stderr: error.message,
        exitCode: 1,
      }
    }
    throw error
  }
}

async function vncIsUp(sandbox: Sandbox): Promise<boolean> {
  const result = await outputOf(
    sandbox,
    "curl -fsS --max-time 1 -o /dev/null http://127.0.0.1:6080/ && echo up || echo down",
    { timeoutMs: 5_000 }
  )
  return result.stdout.includes("up")
}

async function ensureDesktop(sandbox: Sandbox): Promise<void> {
  if (await vncIsUp(sandbox)) return
  await sandbox.execDetachedWith("bash", (builder) =>
    builder.args([DESKTOP_ENTRY]).stdinNull()
  )
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await vncIsUp(sandbox)) return
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  throw new DesktopRuntimeError(
    "Desktop display did not open noVNC on port 6080",
    502,
    "MSB_DESKTOP_FAILED"
  )
}

function observeStatus(status: string): ObservedSandbox {
  if (status === "running" || status === "starting" || status === "draining") {
    return "running"
  }
  if (status === "paused") return "paused"
  if (status === "stopped" || status === "created") return "stopped"
  return "crashed"
}

async function openSandbox(name: string): Promise<Sandbox | null> {
  try {
    return await Sandbox.get(name)
  } catch (error) {
    if (error instanceof SandboxNotFoundError) return null
    throw error
  }
}

const PAUSE_STOP_TIMEOUT_MS = 30_000

async function stopKeepingDisk(sandbox: Sandbox): Promise<void> {
  await sandbox.requestStop()
  try {
    await sandbox.stopWithTimeout(PAUSE_STOP_TIMEOUT_MS)
  } catch (error) {
    const status = await sandbox.status()
    if (
      status === "stopped" ||
      status === "crashed" ||
      status === "created" ||
      status === "draining"
    ) {
      return
    }
    throw error
  }
}

async function settledStatus(sandbox: Sandbox): Promise<string> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const status = await sandbox.status()
    if (status !== "starting" && status !== "draining") return status
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  return sandbox.status()
}

async function runningSandbox(name: string): Promise<Sandbox> {
  let sandbox = await openSandbox(name)
  if (!sandbox) {
    throw new DesktopRuntimeError(
      `Microsandbox desktop ${name} does not exist`,
      404,
      "MSB_NOT_FOUND"
    )
  }
  let status = await settledStatus(sandbox)
  if (status === "paused") {
    await sandbox.resume()
  } else if (
    status === "stopped" ||
    status === "crashed" ||
    status === "created"
  ) {
    sandbox = await Sandbox.startDetached(name)
    status = await settledStatus(sandbox)
  }
  if (status === "paused") await sandbox.resume()
  await ensureDesktop(sandbox)
  return sandbox
}

export function createMicrosandboxRuntime(
  config: MicrosandboxDesktopConfig
): DesktopRuntime {
  const image = config.image.trim()

  return {
    kind: "microsandbox",
    isConfigured: () => image.length > 0,
    notConfigured: NOT_CONFIGURED,
    async create(input) {
      if (!image)
        throw new DesktopRuntimeError(
          NOT_CONFIGURED.message,
          503,
          NOT_CONFIGURED.code
        )
      const name = microsandboxName(input.userId)
      const port = microsandboxVncPort(name)
      try {
        const sandbox = await Sandbox.builder(name)
          .image(image)
          .cpus(config.cpus)
          .memory(config.memoryMib)
          .rootDisk(ROOT_DISK_MIB)
          .portBind(config.vncBind, port, 6080)
          .detached(true)
          .pullPolicy("if-missing")
          .connectOrCreate()
        await sandbox.detach()
        await runningSandbox(name)
        return { sandboxId: name }
      } catch (error) {
        if (error instanceof ImageNotFoundError) {
          fail(error, "MSB_IMAGE_MISSING")
        }
        fail(error, "MSB_CREATE_FAILED")
      }
    },
    async observe(sandboxId) {
      try {
        const sandbox = await openSandbox(sandboxId)
        if (!sandbox) return "missing"
        return observeStatus(await sandbox.status())
      } catch (error) {
        fail(error, "MSB_GET_FAILED")
      }
    },
    async get(sandboxId) {
      try {
        const sandbox = await openSandbox(sandboxId)
        if (!sandbox) return null
        const status = observeStatus(await sandbox.status())
        if (status === "running") {
          await ensureDesktop(sandbox)
          return { sandboxId, state: "running" }
        }
        if (
          status === "paused" ||
          status === "stopped" ||
          status === "crashed"
        ) {
          return { sandboxId, state: "paused" }
        }
        return null
      } catch (error) {
        fail(error, "MSB_GET_FAILED")
      }
    },
    async resume(sandboxId) {
      try {
        await runningSandbox(sandboxId)
        return { sandboxId }
      } catch (error) {
        fail(error, "MSB_RESUME_FAILED")
      }
    },
    async pause(sandboxId) {
      try {
        const sandbox = await openSandbox(sandboxId)
        if (!sandbox) {
          throw new DesktopRuntimeError(
            `Microsandbox desktop ${sandboxId} does not exist`,
            404,
            "MSB_NOT_FOUND"
          )
        }
        const step = memoryReleaseSteps(observeStatus(await sandbox.status()))
        if (step === "resume-then-stop") {
          await sandbox.resume()
          await settledStatus(sandbox)
        }
        if (step !== "none") {
          const current = observeStatus(await sandbox.status())
          if (current !== "stopped" && current !== "missing") {
            await stopKeepingDisk(sandbox)
          }
        }
      } catch (error) {
        fail(error, "MSB_PAUSE_FAILED")
      }
    },
    async kill(sandboxId) {
      try {
        const sandbox = await openSandbox(sandboxId)
        if (!sandbox) return
        const status = await sandbox.status()
        if (status === "paused") await sandbox.resume()
        if (status !== "stopped") await sandbox.stop()
        await Sandbox.remove(sandboxId)
      } catch (error) {
        if (error instanceof SandboxNotFoundError) return
        fail(error, "MSB_KILL_FAILED")
      }
    },
    vncUrl(sandboxId, _domain, options) {
      return microsandboxVncUrl(sandboxId, config.vncHost, options)
    },
    async snapshot(sandboxId, options) {
      try {
        const sandbox = await openSandbox(sandboxId)
        if (!sandbox) {
          throw new DesktopRuntimeError(
            `Microsandbox desktop ${sandboxId} does not exist`,
            404,
            "MSB_NOT_FOUND"
          )
        }
        const name = options?.name ?? `snap-${sandboxId}`
        const captured = await sandbox.checkpoint(name)
        const snapshotId = captured.name ?? captured.digest
        return { snapshotId, names: [snapshotId] }
      } catch (error) {
        fail(error, "MSB_SNAPSHOT_FAILED")
      }
    },
    async deleteSnapshot(snapshotId) {
      try {
        await Checkpoint.remove(snapshotId)
        return true
      } catch (error) {
        if (error instanceof SnapshotNotFoundError) return false
        fail(error, "MSB_SNAPSHOT_DELETE_FAILED")
      }
    },
    async run(sandboxId, command, options) {
      try {
        const sandbox = await runningSandbox(sandboxId)
        return await outputOf(sandbox, command, options)
      } catch (error) {
        fail(error, "MSB_COMMAND_FAILED")
      }
    },
    async readFile(sandboxId, path) {
      try {
        const sandbox = await runningSandbox(sandboxId)
        return await sandbox.fs().readToString(path)
      } catch (error) {
        fail(error, "MSB_READ_FAILED")
      }
    },
    async writeFile(sandboxId, path, content) {
      try {
        const sandbox = await runningSandbox(sandboxId)
        await sandbox.fs().write(path, content)
      } catch (error) {
        fail(error, "MSB_WRITE_FAILED")
      }
    },
    async screenshot(sandboxId) {
      try {
        const sandbox = await runningSandbox(sandboxId)
        const shot = await outputOf(
          sandbox,
          "scrot -o /tmp/scorci-shot.png",
          { timeoutMs: 15_000 }
        )
        if (shot.exitCode !== 0) {
          throw new DesktopRuntimeError(
            shot.stderr || "scrot failed",
            502,
            "MSB_SCREENSHOT_FAILED"
          )
        }
        const bytes = await sandbox.fs().read("/tmp/scorci-shot.png")
        return Buffer.from(bytes).toString("base64")
      } catch (error) {
        fail(error, "MSB_SCREENSHOT_FAILED")
      }
    },
  }
}
