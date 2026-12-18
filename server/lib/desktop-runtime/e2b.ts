import "server-only"

import {
  E2BError,
  buildVncUrl,
  captureSandboxScreenshot,
  createSandbox,
  createSandboxSnapshot,
  deleteSandboxSnapshot,
  getSandbox,
  isE2BConfigured,
  killSandbox,
  pauseSandbox,
  readSandboxFile,
  resumeSandbox,
  runSandboxCommand,
  runSandboxCommandWithStdin,
  writeSandboxFile,
} from "./e2b-client"
import { DesktopRuntimeError, type DesktopRuntime } from "./types"

function mapError(error: unknown): never {
  if (error instanceof E2BError) {
    throw new DesktopRuntimeError(error.message, error.status, error.code)
  }
  throw error
}

async function wrap<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (error) {
    mapError(error)
  }
}

export const e2bDesktopRuntime: DesktopRuntime = {
  kind: "e2b",
  isConfigured: isE2BConfigured,
  notConfigured: {
    status: 503,
    code: "E2B_NOT_CONFIGURED",
    message:
      "E2B runtime is not configured. Set E2B_API_URL and E2B_API_KEY (see infra/e2b/README.md).",
  },
  create: (input) => wrap(() => createSandbox(input)),
  get: (sandboxId) => wrap(() => getSandbox(sandboxId)),
  observe: (sandboxId) =>
    wrap(async () => {
      const live = await getSandbox(sandboxId)
      if (!live) return "missing"
      return live.state === "paused" ? "paused" : "running"
    }),
  resume: (sandboxId, timeoutSeconds) =>
    wrap(() => resumeSandbox(sandboxId, timeoutSeconds)),
  pause: (sandboxId) => wrap(() => pauseSandbox(sandboxId)),
  kill: (sandboxId) => wrap(() => killSandbox(sandboxId)),
  vncUrl: (sandboxId, domain, options) =>
    buildVncUrl(sandboxId, domain, options),
  snapshot: (sandboxId, options) =>
    wrap(() => createSandboxSnapshot(sandboxId, options)),
  deleteSnapshot: (snapshotId) => wrap(() => deleteSandboxSnapshot(snapshotId)),
  run: (sandboxId, command, options) =>
    wrap(() =>
      options?.stdin === undefined
        ? runSandboxCommand(sandboxId, command, options)
        : runSandboxCommandWithStdin(sandboxId, command, options.stdin, {
            timeoutMs: options.timeoutMs,
            envs: options.envs,
          })
    ),
  readFile: (sandboxId, path) => wrap(() => readSandboxFile(sandboxId, path)),
  writeFile: (sandboxId, path, content) =>
    wrap(() => writeSandboxFile(sandboxId, path, content)),
  screenshot: (sandboxId) => wrap(() => captureSandboxScreenshot(sandboxId)),
}
