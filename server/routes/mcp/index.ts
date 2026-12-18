import { requireMcpAuth } from "@better-auth/mcp"
import {
  type ServerContext,
  acceptedContent,
  createMcpHandler,
  createRequestStateCodec,
  inputRequired,
  inputResponse,
  McpServer,
} from "@modelcontextprotocol/server"
import { eq } from "drizzle-orm"
import { z } from "zod"

import { env as publicEnv } from "@/env"
import { SETTINGS_BILLING_ENABLED } from "@/lib/settings-billing"
import { auth, mcpResourceUrl } from "@/server/auth"
import { env } from "@/server/env"
import { db } from "@/server/db"
import { desktop } from "@/server/db/schema"
import {
  type BuiltAgentCommand,
  buildBrowserCommand,
  buildStdinFillCommand,
  buildUiCommand,
  shellQuote,
  validateShellCommandForMise,
} from "@/server/lib/agent-tools"
import { characterAudit } from "@/server/lib/audit-summary"
import {
  boundReason,
  buildRequestHumanPayload,
  captureLocation,
  challengeHint,
  clientSupportsFormElicitation,
  decideStatus,
  decideSubmit,
  detectHumanChallenge,
  isHelpLockExempt,
  mutationGate,
  observationPause,
  planAfterType,
  scrubCode,
  withChallengeHint,
} from "@/server/lib/human-help"
import {
  countPendingHelp,
  ensureDesktopRow,
  listHelpRequests,
  loadHelpContext,
  saveHelpRequest,
  setHelpStatus,
} from "@/server/lib/human-help-db"
import { getDesktopRuntime } from "@/server/lib/desktop-runtime"
import {
  MAX_INLINE_BYTES,
  displayPath,
  formatBytes,
  mimeFor,
  resolveDesktopPath,
} from "@/server/lib/desktop-files"
import {
  fileLinkFor,
  listDesktopFiles,
  readDesktopFile,
  writeDesktopFile,
} from "@/server/lib/desktop-files-service"
import { notifyUser } from "@/server/lib/notify"
import {
  pageAllowed,
  type RedactionEntry,
  scrubToolResult,
  valueFor,
} from "@/server/lib/vault"
import {
  listSecrets,
  loadSecret,
  markSecretUsed,
  redactionFor,
} from "@/server/lib/vault-service"
import {
  buildTypeCodeCommand,
  interpretTypeResult,
} from "@/server/lib/type-help-code"
import { resolveUserEntitlements } from "@/server/lib/entitlements"
import { runWithToolContext, toolContext } from "@/server/lib/run-context"
import {
  buildRunReport,
  currentRun,
  FRAMED_TOOLS,
  flushFrames,
  getRunRow,
  listRuns,
  recordFrame,
  reportText,
  setRunTitle,
  shareRun,
} from "@/server/lib/replay"
import { replySteer, takeSteerFor } from "@/server/lib/steer"
import {
  findLiveWorker,
  forkWorker,
  listWorkers,
  stopWorker,
  touchWorker,
  WorkerError,
} from "@/server/lib/workers"
import {
  createDesktopSnapshot,
  getDesktopForUser,
  listSnapshotsForDesktop,
  recordAuditEvent,
  restoreDesktopSnapshot,
  startOrResumeDesktop,
} from "@/server/routes/desktop/service"

const HUMAN_HELP_RULE =
  " When a page is blocked by 2FA, a captcha, SSO, a push approval, or a passkey, do not guess, do not click resend, and do not sign in again. Call request_human and wait."

const desktopRuntime = getDesktopRuntime()

type FileToolResult = {
  isError?: boolean
  content: (
    | { type: "text"; text: string }
    | { type: "image"; data: string; mimeType: string }
    | {
        type: "resource_link"
        uri: string
        name: string
        mimeType: string
        description: string
      }
  )[]
}

/** Binary reads and writes, folder listings and download links (F3). */
async function handleFileTransfer(input: {
  userId: string
  action: "read" | "write" | "list" | "link"
  path: string
  content: string | undefined
}): Promise<FileToolResult> {
  const fail = (text: string): FileToolResult => ({
    isError: true,
    content: [{ type: "text", text }],
  })
  const { userId, action, path, content } = input

  if (action === "list") {
    const listed = await listDesktopFiles(userId, path)
    if (!listed.ok) return fail(listed.message)
    const lines = listed.entries.map(
      (e) =>
        `${e.kind === "dir" ? "dir " : "file"}  ${e.kind === "dir" ? "" : formatBytes(e.size).padStart(9)}  ${e.modifiedAt}  ${e.name}`
    )
    return {
      content: [
        {
          type: "text",
          text: lines.length
            ? `${listed.dir}\n${lines.join("\n")}`
            : `${listed.dir} is empty.`,
        },
      ],
    }
  }

  if (action === "link") {
    const checked = resolveDesktopPath(path)
    if (!checked.ok) return fail(checked.message)
    const link = fileLinkFor(userId, checked.path)
    const name = checked.path.split("/").pop() ?? "file"
    return {
      content: [
        {
          type: "resource_link",
          uri: link.url,
          name,
          mimeType: mimeFor(name),
          description: `Download link for ${displayPath(checked.path)}, valid until ${link.expiresAt}.`,
        },
        {
          type: "text",
          text: `Download ${displayPath(checked.path)}: ${link.url} (expires ${link.expiresAt})`,
        },
      ],
    }
  }

  if (action === "write") {
    if (content === undefined)
      return fail("content is required when action is 'write'")
    const bytes = Buffer.from(content, "base64")
    if (bytes.length === 0 && content.length > 0)
      return fail("content is not valid base64.")
    const written = await writeDesktopFile(userId, path, bytes, {
      overwrite: true,
      actor: "agent",
      tool: "desktop_file",
    })
    if (!written.ok) return fail(written.message)
    return {
      content: [
        {
          type: "text",
          text: `Wrote ${written.path} (${formatBytes(written.size)})`,
        },
      ],
    }
  }

  const read = await readDesktopFile(userId, path, {
    actor: "agent",
    tool: "desktop_file",
  })
  if (!read.ok) return fail(read.message)
  const mimeType = mimeFor(read.name)
  if (
    read.bytes.length <= MAX_INLINE_BYTES * 4 &&
    /^image\/(png|jpeg|gif|webp)$/.test(mimeType)
  ) {
    return {
      content: [
        { type: "image", data: read.bytes.toString("base64"), mimeType },
      ],
    }
  }
  if (read.bytes.length <= MAX_INLINE_BYTES) {
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            path: displayPath(read.path),
            size: read.bytes.length,
            mimeType,
            base64: read.bytes.toString("base64"),
          }),
        },
      ],
    }
  }
  const link = fileLinkFor(userId, read.path)
  return {
    content: [
      {
        type: "resource_link",
        uri: link.url,
        name: read.name,
        mimeType,
        description: `${formatBytes(read.bytes.length)}, link valid until ${link.expiresAt}.`,
      },
      {
        type: "text",
        text: `${displayPath(read.path)} is ${formatBytes(read.bytes.length)}, too big to return inline. Download: ${link.url} (expires ${link.expiresAt})`,
      },
    ],
  }
}

/** Desktop tools that can run on a forked worker instead of the main desktop. */
const WORKER_TOOLS = new Set([
  "desktop_click",
  "desktop_type",
  "desktop_shell",
  "desktop_file",
  "desktop_browser",
  "desktop_ui",
  "desktop_secret",
  "desktop_screenshot",
])

const WORKER_ARG_HELP =
  'Optional. Run this on a forked worker (id, id prefix or label from desktop_workers) instead of the main desktop. Leave out, or pass "main", for the main desktop.'

function withWorkerArg(name: string, config: unknown): unknown {
  if (!WORKER_TOOLS.has(name) || !config || typeof config !== "object")
    return config
  const c = config as { inputSchema?: unknown; description?: string }
  const schema = c.inputSchema as
    | { extend?: (shape: Record<string, unknown>) => unknown }
    | undefined
  if (!schema || typeof schema.extend !== "function") return config
  return {
    ...c,
    inputSchema: schema.extend({
      worker: z.string().max(64).optional().describe(WORKER_ARG_HELP),
    }),
    description: `${c.description ?? ""} Accepts \`worker\` to act on a forked desktop.`,
  }
}

/**
 * After every tool call: record a replay step for calls that change the screen, then hand the agent any steer
 * notes the person watching sent for this desktop (or worker).
 */
async function afterToolCall(
  ctx: {
    userId: string
    tool: string
    worker?: string
    target?: { desktopId: string; sandboxId: string; workerId: string | null }
    audit?: { summary: string; status: string }
  },
  result: unknown
): Promise<unknown> {
  if (!ctx.userId) return result
  const res = result as { isError?: boolean; content?: unknown[] } | null
  if (ctx.target && FRAMED_TOOLS.has(ctx.tool)) {
    void recordFrame({
      ...ctx.target,
      userId: ctx.userId,
      tool: ctx.tool,
      summary: ctx.audit?.summary ?? (res?.isError ? "failed" : "done"),
      status: ctx.audit?.status ?? (res?.isError ? "error" : "ok"),
    })
  }
  let desktopId = ctx.target?.desktopId
  let workerId = ctx.target?.workerId ?? null
  if (!desktopId) {
    if (ctx.worker) {
      const w = await findLiveWorker(ctx.userId, ctx.worker).catch(() => null)
      if (!w) return result
      desktopId = w.desktopId
      workerId = w.id
    } else {
      const [main] = await db
        .select({ id: desktop.id })
        .from(desktop)
        .where(eq(desktop.userId, ctx.userId))
        .limit(1)
      desktopId = main?.id
    }
  }
  if (!desktopId) return result
  const note = await takeSteerFor(desktopId, workerId).catch(() => null)
  if (!note || !res || !Array.isArray(res.content)) return result
  return { ...res, content: [...res.content, { type: "text", text: note }] }
}

async function rejectIfOverDailyQuota(
  userId: string,
  tool: string,
  summary: string
): Promise<string | null> {
  const [existing] = await db
    .select({ id: desktop.id })
    .from(desktop)
    .where(eq(desktop.userId, userId))
    .limit(1)
  const entitlement = await resolveUserEntitlements(userId)
  if (
    entitlement.limits.dailyMcpCallsLimit !== null &&
    entitlement.usage.mcpCallsToday >= entitlement.limits.dailyMcpCallsLimit
  ) {
    if (existing) {
      await recordAuditEvent({
        desktopId: existing.id,
        userId,
        actor: "agent",
        tool,
        summary: `blocked (${summary}): daily free-tier limit (${entitlement.usage.mcpCallsToday}/${entitlement.limits.dailyMcpCallsLimit}) reached`,
        status: "blocked",
      })
    }
    void notifyUser(userId, "quota_reached")
    const upgrade = SETTINGS_BILLING_ENABLED
      ? " Upgrade to Personal or Team at /settings/billing."
      : " Calls resume at midnight UTC; the desktop and its files stay as they are."
    return `Daily free-tier limit reached (${entitlement.usage.mcpCallsToday}/${entitlement.limits.dailyMcpCallsLimit} MCP tool calls today).${upgrade}`
  }
  return null
}

async function challengeKindForDesktop(sandboxId: string) {
  const location = await readOpenPage(sandboxId)
  let sample = ""
  try {
    const htmlCmd = buildBrowserCommand({ action: "get", kind: "html" })
    const html = await desktopRuntime.run(sandboxId, htmlCmd.command, {
      timeoutMs: 15_000,
    })
    if (html.exitCode === 0) sample = html.stdout.slice(0, 20_000)
  } catch {
    sample = ""
  }
  return detectHumanChallenge({ url: location.pageUrl, text: sample })
}

async function readOpenPage(sandboxId: string): Promise<{
  pageUrl: string
  tabKey: string
}> {
  try {
    const urlCmd = buildBrowserCommand({ action: "get", kind: "url" })
    const urlResult = await desktopRuntime.run(sandboxId, urlCmd.command, {
      timeoutMs: 15_000,
    })
    if (urlResult.exitCode !== 0) return { pageUrl: "", tabKey: "" }
    const tabsCmd = buildBrowserCommand({ action: "tabs" })
    const tabsResult = await desktopRuntime.run(sandboxId, tabsCmd.command, {
      timeoutMs: 15_000,
    })
    return captureLocation(
      urlResult.stdout,
      tabsResult.exitCode === 0 ? tabsResult.stdout : ""
    )
  } catch {
    return { pageUrl: "", tabKey: "" }
  }
}

async function resolveTargetDesktop(
  userId: string,
  tool: string,
  summary: string,
  requireWriteControl: boolean
): Promise<
  | { ok: true; desktopId: string; sandboxId: string }
  | { ok: false; message: string }
> {
  const ctx = toolContext()
  if (ctx?.worker) {
    const worker = await findLiveWorker(userId, ctx.worker)
    if (!worker || !worker.sandboxId || worker.status !== "running") {
      return {
        ok: false,
        message: `No running worker "${ctx.worker}". List workers with desktop_workers, or leave out \`worker\` to use the main desktop.`,
      }
    }
    await touchWorker(worker.id)
    ctx.target = {
      desktopId: worker.desktopId,
      sandboxId: worker.sandboxId,
      workerId: worker.id,
    }
    return {
      ok: true,
      desktopId: worker.desktopId,
      sandboxId: worker.sandboxId,
    }
  }
  const resolved = await resolveMainDesktop(
    userId,
    tool,
    summary,
    requireWriteControl
  )
  if (resolved.ok && ctx)
    ctx.target = {
      desktopId: resolved.desktopId,
      sandboxId: resolved.sandboxId,
      workerId: null,
    }
  return resolved
}

async function resolveMainDesktop(
  userId: string,
  tool: string,
  summary: string,
  requireWriteControl: boolean
): Promise<
  | { ok: true; desktopId: string; sandboxId: string }
  | { ok: false; message: string }
> {
  const [existing] = await db
    .select()
    .from(desktop)
    .where(eq(desktop.userId, userId))
    .limit(1)

  if (requireWriteControl && existing) {
    const pendingHelp =
      existing.takeoverActive || isHelpLockExempt(tool)
        ? 0
        : await countPendingHelp(existing.id)
    const gate = mutationGate({
      tool,
      writes: true,
      takeoverActive: existing.takeoverActive,
      pendingHelp,
    })
    if (!gate.allow) {
      await recordAuditEvent({
        desktopId: existing.id,
        userId,
        actor: "agent",
        tool,
        summary: existing.takeoverActive
          ? `blocked (${summary}): human takeover active`
          : `blocked (${summary}): human help pending`,
        status: "blocked",
      })
      return { ok: false, message: gate.message }
    }
  }

  const quotaMessage = await rejectIfOverDailyQuota(userId, tool, summary)
  if (quotaMessage) {
    return { ok: false, message: quotaMessage }
  }

  if (existing?.takeoverActive) {
    const pending = await listHelpRequests(existing.id, "pending")
    const pause = observationPause({
      tool,
      takeoverActive: true,
      pendingKinds: pending.map((row) => row.kind),
    })
    if (pause.pause) {
      return { ok: false, message: pause.message }
    }
  }

  if (existing && existing.status === "running" && existing.sandboxId) {
    return {
      ok: true,
      desktopId: existing.id,
      sandboxId: existing.sandboxId,
    }
  }

  const started = await startOrResumeDesktop(userId)
  if (!started.ok || !started.data.desktop?.sandboxId) {
    const message = started.ok
      ? "Desktop provisioned without a sandbox ID"
      : started.message
    if (existing) {
      await recordAuditEvent({
        desktopId: existing.id,
        userId,
        actor: "agent",
        tool,
        summary: `error (${summary}): ${message}`,
        status: "error",
      })
    }
    return { ok: false, message }
  }

  return {
    ok: true,
    desktopId: started.data.desktop.id,
    sandboxId: started.data.desktop.sandboxId,
  }
}

async function runAgentCliTool(options: {
  userId: string
  tool: "desktop_browser" | "desktop_ui"
  build: () => BuiltAgentCommand
  timeoutMs: number
  emptyOutputMessage: string
  hintUrl?: string
  annotateChallenge?: boolean
}) {
  if (!options.userId) {
    return {
      isError: true,
      content: [
        { type: "text" as const, text: "Missing authenticated user ID." },
      ],
    }
  }

  let built: BuiltAgentCommand
  try {
    built = options.build()
  } catch (error) {
    return {
      isError: true,
      content: [
        {
          type: "text" as const,
          text:
            error instanceof Error ? error.message : "Invalid tool arguments",
        },
      ],
    }
  }

  const target = await resolveTargetDesktop(
    options.userId,
    options.tool,
    built.summary,
    built.requireWriteControl
  )
  if (!target.ok) {
    return {
      isError: true,
      content: [{ type: "text" as const, text: target.message }],
    }
  }

  try {
    const result = await desktopRuntime.run(target.sandboxId, built.command, {
      timeoutMs: options.timeoutMs,
    })
    const ok = result.exitCode === 0
    await recordAuditEvent({
      desktopId: target.desktopId,
      userId: options.userId,
      actor: "agent",
      tool: options.tool,
      summary: ok
        ? built.summary
        : `${built.summary} (exit ${result.exitCode})`,
      status: ok ? "ok" : "error",
    })
    const body = ok
      ? result.stdout || options.emptyOutputMessage
      : result.stderr ||
        result.stdout ||
        `${options.tool} exited with ${result.exitCode}`
    const text =
      ok && options.annotateChallenge
        ? withChallengeHint(
            body,
            detectHumanChallenge({ url: options.hintUrl, text: body })
          )
        : body
    return {
      isError: !ok,
      content: [
        {
          type: "text" as const,
          text,
        },
      ],
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : `${options.tool} failed`
    await recordAuditEvent({
      desktopId: target.desktopId,
      userId: options.userId,
      actor: "agent",
      tool: options.tool,
      summary: `${built.summary} failed`,
      status: "error",
    })
    return {
      isError: true,
      content: [{ type: "text" as const, text: message }],
    }
  }
}

const mcpHttpHandler = createMcpHandler((ctx) => {
  const userId =
    typeof ctx.authInfo?.extra?.userId === "string"
      ? ctx.authInfo.extra.userId
      : ""

  const codeState =
    userId && new TextEncoder().encode(env.BETTER_AUTH_SECRET).byteLength >= 32
      ? createRequestStateCodec<{ requestId: string }>({
          key: env.BETTER_AUTH_SECRET,
          ttlSeconds: 600,
          bind: () => userId,
        })
      : null

  const server = new McpServer(
    {
      name: "scorci",
      version: "1.0.0",
    },
    {
      instructions:
        "This persistent cloud desktop enforces mise for development environments and CLI tools. Default tools (node@24, pnpm, bun, glow, uv, ripgrep) are pre-installed via /home/agent/.config/mise/config.toml. Always install or switch runtimes and tools with mise (e.g. `mise use -g glow` or `mise install`) rather than apt, apt-get, dpkg, brew, nvm, fnm, or volta." +
        " For sign-ins, call desktop_secret list first: when the owner saved a login or 2FA key for the site, fill it by name instead of asking the human." +
        HUMAN_HELP_RULE +
        ' The person watching can send you notes while you work; they arrive appended to your tool results under "Message from the person watching". Follow them and acknowledge with steer_reply.' +
        " For jobs with independent parts (several sites, several accounts, A/B attempts), desktop_fork makes parallel worker desktops; pass `worker` to desktop tools to use one, and stop it with desktop_worker_stop when done." +
        " When you finish a task, call run_report (with a title) and give the user the summary; pass share=true when they want a replay link.",
      requestState: codeState ? { verify: codeState.verify } : undefined,
    }
  )

  /*
   * Vault redaction: any secret value of this user that shows up in any tool
   * result (page text, HTML, shell output, files) is replaced by
   * [secret:NAME] before it reaches the agent. Loaded once per request.
   */
  let redactions: Promise<RedactionEntry[]> | null = null
  const scrub = async <R>(result: R): Promise<R> => {
    if (!userId) return result
    redactions ??= redactionFor(userId).catch(() => [])
    return scrubToolResult(result, await redactions)
  }
  const registerTool = server.registerTool.bind(server)
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- same signature, handler result is post-processed
  server.registerTool = ((
    name: string,
    config: unknown,
    handler: (...args: unknown[]) => unknown
  ) =>
    // oxlint-disable-next-line typescript/no-unsafe-argument -- passthrough of the SDK's own arguments
    (registerTool as (...a: unknown[]) => unknown)(
      name,
      withWorkerArg(name, config),
      async (...args: unknown[]) => {
        const params = (args[0] ?? {}) as { worker?: unknown }
        const ctx = {
          userId: userId ?? "",
          tool: name,
          worker:
            WORKER_TOOLS.has(name) &&
            typeof params.worker === "string" &&
            params.worker.trim() &&
            params.worker.trim() !== "main"
              ? params.worker.trim()
              : undefined,
        } as Parameters<typeof runWithToolContext>[0]
        const result = await runWithToolContext(ctx, async () =>
          scrub(await handler(...args))
        )
        return afterToolCall(ctx, result)
      }
    )) as unknown as typeof server.registerTool

  const textResult = (text: string, isError = false) => ({
    ...(isError ? { isError: true } : {}),
    content: [{ type: "text" as const, text }],
  })
  const mainDesktopRow = async () => {
    if (!userId) return null
    const [row] = await db
      .select()
      .from(desktop)
      .where(eq(desktop.userId, userId))
      .limit(1)
    return row ?? null
  }

  server.registerTool(
    "steer_reply",
    {
      title: "Answer the Person Watching",
      description:
        "Acknowledge or answer a steer note the person watching sent you (notes arrive appended to your tool results). Keep it short: what you will do differently, or why you cannot.",
      inputSchema: z.object({
        reply: z
          .string()
          .min(1)
          .max(600)
          .describe("Your answer, shown next to their note."),
        id: z
          .string()
          .max(40)
          .optional()
          .describe(
            "The id in brackets from the note; defaults to the latest one."
          ),
      }),
    },
    async ({ reply, id }) => {
      const main = await mainDesktopRow()
      if (!main) return textResult("No desktop yet.", true)
      const answered = await replySteer(main.id, id, reply)
      return answered
        ? textResult(`Sent. They see: "${answered.reply}"`)
        : textResult("No steer note is waiting for an answer.", true)
    }
  )

  server.registerTool(
    "desktop_fork",
    {
      title: "Fork the Desktop into a Parallel Worker",
      description:
        "Copy the main desktop (files, sign-ins, open apps) into a new worker desktop that runs at the same time. Use it to split a job into parallel parts or to try two approaches. Forks the live desktop by default, or a saved checkpoint. Then pass the returned id as `worker` to desktop_browser, desktop_click, desktop_shell and the other desktop tools. Workers stop after 20 minutes idle or 60 minutes in total; stop them yourself with desktop_worker_stop when done.",
      inputSchema: z.object({
        label: z
          .string()
          .max(40)
          .optional()
          .describe('Short name, e.g. "prices-eu".'),
        task: z
          .string()
          .max(500)
          .optional()
          .describe("What this worker is for; shown to the person watching."),
        checkpoint: z
          .string()
          .max(80)
          .optional()
          .describe(
            "Checkpoint id or name to start from instead of the live desktop."
          ),
      }),
    },
    async ({ label, task, checkpoint }) => {
      if (!userId) return textResult("Missing authenticated user ID.", true)
      try {
        const w = await forkWorker(userId, {
          label,
          task,
          checkpointId: checkpoint,
        })
        const main = await mainDesktopRow()
        if (main)
          await recordAuditEvent({
            desktopId: main.id,
            userId,
            actor: "agent",
            tool: "desktop.fork",
            summary: `forked worker "${w.label}" (${w.id.slice(0, 8)})${checkpoint ? ` from checkpoint ${checkpoint}` : " from the live desktop"}`,
          })
        return textResult(
          JSON.stringify(
            {
              worker: w.id,
              label: w.label,
              status: w.status,
              next: `Pass worker: "${w.id.slice(0, 8)}" to desktop tools to act on it.`,
            },
            null,
            2
          )
        )
      } catch (error) {
        return textResult(
          error instanceof WorkerError
            ? error.message
            : `Fork failed: ${error instanceof Error ? error.message : "unknown"}`,
          true
        )
      }
    }
  )

  server.registerTool(
    "desktop_workers",
    {
      title: "List Parallel Workers",
      description:
        "List the worker desktops forked from the main one, with id, label, task and status.",
      inputSchema: z.object({}),
    },
    async () => {
      const main = await mainDesktopRow()
      if (!main) return textResult("No desktop yet.", true)
      const workers = await listWorkers(main.id)
      if (!workers.length)
        return textResult("No workers. Create one with desktop_fork.")
      return textResult(
        JSON.stringify(
          workers.map((w) => ({
            id: w.id.slice(0, 8),
            label: w.label,
            task: w.task,
            status: w.status,
            error: w.error,
            startedAt: w.createdAt,
            lastCall: w.lastActiveAt,
          })),
          null,
          2
        )
      )
    }
  )

  server.registerTool(
    "desktop_worker_stop",
    {
      title: "Stop a Parallel Worker",
      description:
        "Stop a worker desktop when its part of the job is done. Anything not copied off it is lost; the main desktop is not touched.",
      inputSchema: z.object({
        worker: z
          .string()
          .min(1)
          .max(64)
          .describe("Worker id, id prefix or label."),
      }),
    },
    async ({ worker }) => {
      if (!userId) return textResult("Missing authenticated user ID.", true)
      try {
        const w = await stopWorker(userId, worker)
        const main = await mainDesktopRow()
        if (main)
          await recordAuditEvent({
            desktopId: main.id,
            userId,
            actor: "agent",
            tool: "desktop.worker.stop",
            summary: `stopped worker "${w.label}" (${w.id.slice(0, 8)})`,
          })
        return textResult(`Stopped worker "${w.label}".`)
      } catch (error) {
        return textResult(
          error instanceof WorkerError ? error.message : "Stop failed.",
          true
        )
      }
    }
  )

  server.registerTool(
    "run_report",
    {
      title: "Report on This Run",
      description:
        "Summarise the current run (or a past one): duration, steps, tools used, sites, files written, errors, human takeovers and steer notes, plus the last steps. Name the run with `title`, and pass share=true to get a replay link anyone can open. Call it when you finish a task and give the report to the user.",
      inputSchema: z.object({
        title: z
          .string()
          .max(120)
          .optional()
          .describe("Name for this run, e.g. the task."),
        share: z.boolean().optional().describe("Create a public replay link."),
        run: z
          .string()
          .max(40)
          .optional()
          .describe("A past run id (prefix) instead of the current one."),
        worker: z
          .string()
          .max(64)
          .optional()
          .describe("Report on a worker's run instead of the main desktop's."),
      }),
    },
    async ({ title, share, run, worker }) => {
      if (!userId) return textResult("Missing authenticated user ID.", true)
      const main = await mainDesktopRow()
      if (!main) return textResult("No desktop yet.", true)
      await flushFrames(main.id)
      let row = null
      if (run) {
        const runs = await listRuns(main.id, 50)
        const hit = runs.find((r) => r.id.startsWith(run.trim()))
        row = hit ? await getRunRow(hit.id) : null
        if (!row) return textResult(`No run "${run}".`, true)
      } else {
        let workerId: string | null = null
        if (worker && worker !== "main") {
          const w = await findLiveWorker(userId, worker)
          if (!w) return textResult(`No running worker "${worker}".`, true)
          workerId = w.id
        }
        row = await currentRun(main.id, userId, workerId)
      }
      if (title) await setRunTitle(row.id, title)
      let url: string | null = null
      if (share) {
        const token = await shareRun(row.id, true)
        url = token
          ? `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/replay/${token}`
          : null
      } else if (row.shareToken) {
        url = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/replay/${row.shareToken}`
      }
      const fresh = (await getRunRow(row.id)) ?? row
      return textResult(reportText(await buildRunReport(fresh), url))
    }
  )

  server.registerTool(
    "desktop_secret",
    {
      title: "Use a Saved Login or 2FA Code",
      description:
        "The owner's vault. 'list' shows saved secret names, their kind (login, totp, text) and the sites each may be used on; it never shows values. " +
        "'fill' types a secret into a field of the page that is open now, by element ref from desktop_browser snapshot: field 'username' or 'password' for a login, 'code' for a 2FA (TOTP) secret, 'value' for a text secret. " +
        "The server fills it only when the current page is https on one of the secret's allowed sites. You never see the value, and it is shown as [secret:NAME] in any output. " +
        "Use this before request_human for logins and authenticator codes. Blocked during human takeover.",
      inputSchema: z.object({
        action: z.enum(["list", "fill"]),
        name: z.string().max(48).optional(),
        field: z.enum(["username", "password", "code", "value"]).optional(),
        ref: z.string().max(200).optional(),
      }),
    },
    async ({ action, name, field, ref }) => {
      const fail = (text: string) => ({
        isError: true,
        content: [{ type: "text" as const, text }],
      })
      if (!userId) return fail("Missing authenticated user ID.")

      if (action === "list") {
        const secrets = await listSecrets(userId)
        if (secrets.length === 0) {
          return {
            content: [
              {
                type: "text" as const,
                text: "The vault is empty. The owner can add logins and 2FA keys at /settings/vault. Until then, use request_human for sign-ins.",
              },
            ],
          }
        }
        const lines = secrets.map((s) => {
          const fields =
            s.kind === "login"
              ? "username, password"
              : s.kind === "totp"
                ? "code"
                : "value"
          return `${s.name}  ${s.kind}  fields: ${fields}  sites: ${s.hosts.join(", ")}${s.hint && s.kind === "login" ? `  user: ${s.hint}` : ""}`
        })
        return { content: [{ type: "text" as const, text: lines.join("\n") }] }
      }

      if (!name || !field || !ref)
        return fail(
          "fill needs name, field and ref (an element ref such as @e12 from desktop_browser snapshot)."
        )
      const summary = `fill ${field} from ${name.toUpperCase()} into ${ref}`
      const target = await resolveTargetDesktop(
        userId,
        "desktop_secret",
        summary,
        true
      )
      if (!target.ok) return fail(target.message)

      const loaded = await loadSecret(userId, name)
      if (!loaded) {
        const names = (await listSecrets(userId)).map((s) => s.name)
        return fail(
          `No secret named ${name}. Saved: ${names.length ? names.join(", ") : "none"}.`
        )
      }
      const audit = (text: string, status?: "ok" | "blocked" | "error") =>
        recordAuditEvent({
          desktopId: target.desktopId,
          userId,
          actor: "agent",
          tool: "desktop_secret",
          summary: text,
          status,
        })

      const location = await readOpenPage(target.sandboxId)
      const allowed = pageAllowed(location.pageUrl, loaded.secret.hosts)
      if (!allowed.ok) {
        await audit(
          `blocked ${summary}: page ${allowed.host ?? "unknown"} is not an allowed site`,
          "blocked"
        )
        return fail(
          `${loaded.secret.name} may only be filled on https pages of ${loaded.secret.hosts.join(", ")}. The open page is ${allowed.host ?? "unknown"}. Open the right site first.`
        )
      }
      const picked = valueFor(loaded.value, field)
      if (!picked.ok) return fail(picked.message)

      let result: { exitCode: number; stderr: string }
      try {
        result = await desktopRuntime.run(
          target.sandboxId,
          buildStdinFillCommand(ref),
          {
            timeoutMs: 30_000,
            stdin: picked.value,
          }
        )
      } catch {
        result = { exitCode: 1, stderr: "the desktop did not respond" }
      }
      if (result.exitCode !== 0) {
        await audit(`${summary} on ${allowed.host}: failed`, "error")
        return fail(
          `Could not fill ${ref}. Take a fresh desktop_browser snapshot and use a current ref.`
        )
      }
      await markSecretUsed(loaded.secret.id, allowed.host)
      await audit(`${summary} on ${allowed.host}`)
      return {
        content: [
          {
            type: "text" as const,
            text: `Filled ${field} from ${loaded.secret.name} into ${ref} on ${allowed.host}. The value is hidden from you.`,
          },
        ],
      }
    }
  )

  server.registerTool(
    "desktop_status",
    {
      title: "Desktop Status",
      description:
        "Inspect the status, sandbox ID, VNC URL, plan quota, and human takeover lock of the user's persistent cloud desktop.",
      inputSchema: z.object({}),
    },
    async () => {
      if (!userId) {
        return {
          isError: true,
          content: [{ type: "text", text: "Missing authenticated user ID." }],
        }
      }
      const state = await getDesktopForUser(userId)
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                runtimeConfigured: state.runtimeConfigured,
                desktop: state.desktop,
                entitlement: state.entitlement,
              },
              null,
              2
            ),
          },
        ],
      }
    }
  )

  server.registerTool(
    "desktop_screenshot",
    {
      title: "Capture Screenshot",
      description:
        "Capture a PNG screenshot of DISPLAY=:99 on the user's persistent cloud desktop.",
      inputSchema: z.object({}),
    },
    async () => {
      if (!userId) {
        return {
          isError: true,
          content: [{ type: "text", text: "Missing authenticated user ID." }],
        }
      }

      const target = await resolveTargetDesktop(
        userId,
        "desktop_screenshot",
        "capture DISPLAY=:99",
        false
      )
      if (!target.ok) {
        return {
          isError: true,
          content: [{ type: "text", text: target.message }],
        }
      }

      try {
        const base64Png = await desktopRuntime.screenshot(target.sandboxId)
        const kind = await challengeKindForDesktop(target.sandboxId)
        await recordAuditEvent({
          desktopId: target.desktopId,
          userId,
          actor: "agent",
          tool: "desktop_screenshot",
          summary: "captured DISPLAY=:99 PNG",
        })
        return {
          content: [
            {
              type: "image" as const,
              data: base64Png,
              mimeType: "image/png",
            },
            ...(kind
              ? [{ type: "text" as const, text: challengeHint(kind) }]
              : []),
          ],
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Screenshot failed"
        await recordAuditEvent({
          desktopId: target.desktopId,
          userId,
          actor: "agent",
          tool: "desktop_screenshot",
          summary: "screenshot failed",
          status: "error",
        })
        return {
          isError: true,
          content: [{ type: "text", text: message }],
        }
      }
    }
  )

  server.registerTool(
    "desktop_click",
    {
      title: "Click Mouse",
      description:
        "Move the mouse to (x, y) on DISPLAY=:99 and click. Blocked while human takeover is active." +
        HUMAN_HELP_RULE,
      inputSchema: z.object({
        x: z.number().int().min(0),
        y: z.number().int().min(0),
        button: z.enum(["left", "right", "middle"]).optional(),
        doubleClick: z.boolean().optional(),
      }),
    },
    async ({ x, y, button = "left", doubleClick = false }) => {
      if (!userId) {
        return {
          isError: true,
          content: [{ type: "text", text: "Missing authenticated user ID." }],
        }
      }

      const summary = `${button}${doubleClick ? " double" : ""} click (${x}, ${y})`
      const target = await resolveTargetDesktop(
        userId,
        "desktop_click",
        summary,
        true
      )
      if (!target.ok) {
        return {
          isError: true,
          content: [{ type: "text", text: target.message }],
        }
      }

      const buttonCode = button === "middle" ? 2 : button === "right" ? 3 : 1
      const cmd = doubleClick
        ? `xdotool mousemove ${x} ${y} sleep 0.05 click --repeat 2 --delay 80 ${buttonCode}`
        : `xdotool mousemove ${x} ${y} sleep 0.05 click ${buttonCode}`

      try {
        const result = await desktopRuntime.run(target.sandboxId, cmd)
        const ok = result.exitCode === 0
        await recordAuditEvent({
          desktopId: target.desktopId,
          userId,
          actor: "agent",
          tool: "desktop_click",
          summary: ok ? summary : `${summary} (exit ${result.exitCode})`,
          status: ok ? "ok" : "error",
        })
        return {
          isError: !ok,
          content: [
            {
              type: "text",
              text: ok
                ? `Clicked (${x}, ${y})`
                : result.stderr || `xdotool exited with ${result.exitCode}`,
            },
          ],
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Click failed"
        await recordAuditEvent({
          desktopId: target.desktopId,
          userId,
          actor: "agent",
          tool: "desktop_click",
          summary: message,
          status: "error",
        })
        return {
          isError: true,
          content: [{ type: "text", text: message }],
        }
      }
    }
  )

  server.registerTool(
    "desktop_type",
    {
      title: "Type Text",
      description:
        "Type text into the focused window on DISPLAY=:99, optionally pressing Return. Blocked while human takeover is active." +
        HUMAN_HELP_RULE,
      inputSchema: z.object({
        text: z.string().min(1),
        pressEnter: z.boolean().optional(),
      }),
    },
    async ({ text, pressEnter = false }) => {
      if (!userId) {
        return {
          isError: true,
          content: [{ type: "text", text: "Missing authenticated user ID." }],
        }
      }

      const summary = characterAudit(
        "type",
        text.length,
        pressEnter ? ["enter"] : []
      )
      const target = await resolveTargetDesktop(
        userId,
        "desktop_type",
        summary,
        true
      )
      if (!target.ok) {
        return {
          isError: true,
          content: [{ type: "text", text: target.message }],
        }
      }

      const typeCmd = `xdotool type --clearmodifiers --delay 12 -- ${shellQuote(text)}`
      const cmd = pressEnter ? `${typeCmd} && xdotool key Return` : typeCmd

      try {
        const result = await desktopRuntime.run(target.sandboxId, cmd)
        const ok = result.exitCode === 0
        await recordAuditEvent({
          desktopId: target.desktopId,
          userId,
          actor: "agent",
          tool: "desktop_type",
          summary: ok
            ? summary
            : characterAudit("type", text.length, [
                ...(pressEnter ? ["enter"] : []),
                `exit ${result.exitCode}`,
              ]),
          status: ok ? "ok" : "error",
        })
        return {
          isError: !ok,
          content: [
            {
              type: "text",
              text: ok
                ? `Typed ${text.length} characters`
                : result.stderr || `xdotool exited with ${result.exitCode}`,
            },
          ],
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Type failed"
        await recordAuditEvent({
          desktopId: target.desktopId,
          userId,
          actor: "agent",
          tool: "desktop_type",
          summary: characterAudit("type", text.length, ["failed"]),
          status: "error",
        })
        return {
          isError: true,
          content: [{ type: "text", text: message }],
        }
      }
    }
  )

  server.registerTool(
    "desktop_shell",
    {
      title: "Run Shell Command",
      description:
        "Execute a shell command inside the user's persistent cloud desktop with DISPLAY=:99. Each call waits up to 30 seconds for the command to finish; start servers and other long-running processes detached, e.g. `setsid nohup <cmd> >/tmp/app.log 2>&1 < /dev/null &`, then poll them. mise is active and enforced for installing dev runtimes/tools (node@24, pnpm, bun, glow, uv, ripgrep pre-installed in ~/.config/mise/config.toml; use `mise use -g <tool>`). Blocked while human takeover is active." +
        HUMAN_HELP_RULE,
      inputSchema: z.object({
        command: z.string().min(1),
      }),
    },
    async ({ command }) => {
      if (!userId) {
        return {
          isError: true,
          content: [{ type: "text", text: "Missing authenticated user ID." }],
        }
      }

      const summary = characterAudit("shell", command.length)
      const miseCheck = validateShellCommandForMise(command)
      if (!miseCheck.ok) {
        const [existing] = await db
          .select({ id: desktop.id })
          .from(desktop)
          .where(eq(desktop.userId, userId))
          .limit(1)
        if (existing) {
          await recordAuditEvent({
            desktopId: existing.id,
            userId,
            actor: "agent",
            tool: "desktop_shell",
            summary: characterAudit("shell", command.length, ["blocked"]),
            status: "blocked",
          })
        }
        return {
          isError: true,
          content: [{ type: "text", text: miseCheck.message }],
        }
      }

      const target = await resolveTargetDesktop(
        userId,
        "desktop_shell",
        summary,
        true
      )
      if (!target.ok) {
        return {
          isError: true,
          content: [{ type: "text", text: target.message }],
        }
      }

      try {
        const result = await desktopRuntime.run(target.sandboxId, command)
        await recordAuditEvent({
          desktopId: target.desktopId,
          userId,
          actor: "agent",
          tool: "desktop_shell",
          summary: characterAudit("shell", command.length, [
            `exit ${result.exitCode}`,
          ]),
          status: result.exitCode === 0 ? "ok" : "error",
        })
        return {
          isError: result.exitCode !== 0,
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
            },
          ],
        }
      } catch (error) {
        const raw =
          error instanceof Error ? error.message : "Shell execution failed"
        const message = /deadline_exceeded|timed out/i.test(raw)
          ? "The command was still running after 30 seconds, so this call stopped waiting. Anything it started may still be running. For servers or other long jobs, start them detached: setsid nohup <cmd> >/tmp/app.log 2>&1 < /dev/null & then check /tmp/app.log or the port."
          : raw
        await recordAuditEvent({
          desktopId: target.desktopId,
          userId,
          actor: "agent",
          tool: "desktop_shell",
          summary: characterAudit("shell", command.length, ["failed"]),
          status: "error",
        })
        return {
          isError: true,
          content: [{ type: "text", text: message }],
        }
      }
    }
  )

  server.registerTool(
    "desktop_file",
    {
      title: "Read, Write, List or Share Files",
      description:
        "Files on the user's persistent cloud desktop. read/write with encoding utf8 (default) handle text at any path. " +
        "With encoding base64, read and write binary files under /home/agent (~): small images come back as images, " +
        "other files up to 256 KB inline as base64, larger ones (up to 8 MB) as a 15-minute download link. " +
        "list shows a folder under ~ (the user's uploads land in ~/Inbox, browser downloads in ~/Downloads). " +
        "link returns a 15-minute download URL for a file under ~ that you can hand to the user. " +
        "Writes are blocked while human takeover is active.",
      inputSchema: z.object({
        action: z.enum(["read", "write", "list", "link"]),
        path: z.string().min(1),
        content: z.string().optional(),
        encoding: z.enum(["utf8", "base64"]).optional(),
      }),
    },
    async ({ action, path, content, encoding }) => {
      if (!userId) {
        return {
          isError: true,
          content: [{ type: "text", text: "Missing authenticated user ID." }],
        }
      }

      if (action === "write" && content === undefined) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "content is required when action is 'write'",
            },
          ],
        }
      }

      const summary = `${action} ${path}`
      const target = await resolveTargetDesktop(
        userId,
        "desktop_file",
        summary,
        action === "write"
      )
      if (!target.ok) {
        return {
          isError: true,
          content: [{ type: "text", text: target.message }],
        }
      }

      if (action === "list" || action === "link" || encoding === "base64") {
        return handleFileTransfer({ userId, action, path, content })
      }

      try {
        if (action === "read") {
          const text = await desktopRuntime.readFile(target.sandboxId, path)
          await recordAuditEvent({
            desktopId: target.desktopId,
            userId,
            actor: "agent",
            tool: "desktop_file",
            summary,
          })
          return {
            content: [{ type: "text", text }],
          }
        }

        await desktopRuntime.writeFile(target.sandboxId, path, content ?? "")
        await recordAuditEvent({
          desktopId: target.desktopId,
          userId,
          actor: "agent",
          tool: "desktop_file",
          summary,
        })
        return {
          content: [{ type: "text", text: `Wrote ${path}` }],
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "File operation failed"
        await recordAuditEvent({
          desktopId: target.desktopId,
          userId,
          actor: "agent",
          tool: "desktop_file",
          summary: `${summary}: ${message}`,
          status: "error",
        })
        return {
          isError: true,
          content: [{ type: "text", text: message }],
        }
      }
    }
  )

  server.registerTool(
    "desktop_snapshot",
    {
      title: "Checkpoint or Restore Snapshot",
      description:
        "List, create, or restore persistent VM snapshots of the user's cloud desktop before or after risky runs. Create and restore are blocked while human takeover is active.",
      inputSchema: z.object({
        action: z.enum(["list", "create", "restore"]),
        name: z.string().min(1).max(80).optional(),
        description: z.string().max(240).optional(),
        snapshotId: z.string().min(1).optional(),
      }),
    },
    async ({ action, name, description, snapshotId }) => {
      if (!userId) {
        return {
          isError: true,
          content: [{ type: "text", text: "Missing authenticated user ID." }],
        }
      }

      if (action === "list") {
        const state = await getDesktopForUser(userId)
        const snapshots = state.desktop
          ? await listSnapshotsForDesktop(state.desktop.id)
          : []
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  snapshots,
                  maxSnapshots: state.entitlement.limits.maxSnapshots,
                  remainingSlots: Math.max(
                    0,
                    state.entitlement.limits.maxSnapshots - snapshots.length
                  ),
                },
                null,
                2
              ),
            },
          ],
        }
      }

      if (action === "create") {
        const summary = `snapshot "${name ?? "agent-checkpoint"}"`
        const target = await resolveTargetDesktop(
          userId,
          "desktop_snapshot",
          summary,
          true
        )
        if (!target.ok) {
          return {
            isError: true,
            content: [{ type: "text", text: target.message }],
          }
        }

        const result = await createDesktopSnapshot(
          userId,
          {
            name: name ?? "agent-checkpoint",
            description,
          },
          "agent"
        )
        if (!result.ok) {
          return {
            isError: true,
            content: [{ type: "text", text: result.message }],
          }
        }

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result.snapshot, null, 2),
            },
          ],
        }
      }

      if (!snapshotId) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "snapshotId is required when action is 'restore'.",
            },
          ],
        }
      }

      const target = await resolveTargetDesktop(
        userId,
        "desktop_snapshot",
        `restore ${snapshotId}`,
        true
      )
      if (!target.ok) {
        return {
          isError: true,
          content: [{ type: "text", text: target.message }],
        }
      }

      const result = await restoreDesktopSnapshot(userId, snapshotId, "agent")
      if (!result.ok) {
        return {
          isError: true,
          content: [{ type: "text", text: result.message }],
        }
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                restored: true,
                desktop: result.data.desktop,
              },
              null,
              2
            ),
          },
        ],
      }
    }
  )

  server.registerTool(
    "desktop_browser",
    {
      title: "Control Persistent Browser",
      description:
        "Drive the persistent headed Chromium on DISPLAY=:99 over CDP using agent-browser accessibility snapshots and short element refs (@e1). The human watches live over noVNC and shares the same cookies and tabs. Mutating actions are blocked during human takeover, while read actions (snapshot, tabs, get) still work." +
        HUMAN_HELP_RULE,
      inputSchema: z.object({
        action: z.enum([
          "snapshot",
          "tabs",
          "get",
          "open",
          "click",
          "fill",
          "type",
          "press",
          "scroll",
          "wait",
          "tab_new",
          "tab_switch",
          "tab_close",
          "back",
          "forward",
          "reload",
        ]),
        url: z.string().min(1).optional(),
        ref: z.string().min(1).optional(),
        text: z.string().optional(),
        key: z.string().min(1).optional(),
        kind: z
          .enum(["url", "title", "text", "html", "value", "box"])
          .optional(),
        direction: z.enum(["up", "down", "left", "right"]).optional(),
        pixels: z.number().int().positive().optional(),
        waitMs: z.number().int().positive().optional(),
        target: z.string().min(1).optional(),
        tabIndex: z.number().int().min(0).optional(),
        interactive: z.boolean().optional(),
        compact: z.boolean().optional(),
        json: z.boolean().optional(),
      }),
    },
    (input) =>
      runAgentCliTool({
        userId,
        tool: "desktop_browser",
        build: () => buildBrowserCommand(input),
        timeoutMs: 45_000,
        emptyOutputMessage: `Completed browser ${input.action}.`,
        hintUrl: input.action === "open" ? input.url : undefined,
        annotateChallenge:
          input.action === "snapshot" ||
          input.action === "get" ||
          input.action === "open" ||
          input.action === "reload" ||
          input.action === "back" ||
          input.action === "forward" ||
          input.action === "tabs",
      })
  )

  server.registerTool(
    "desktop_ui",
    {
      title: "Control Desktop UI (AT-SPI)",
      description:
        "Inspect and operate Linux GUI windows on DISPLAY=:99 via agent-desktop AT-SPI accessibility trees using snapshot-scoped refs (@s...:eN). Read actions (status, list_apps, list_windows, snapshot, find, get) work during human takeover; mutating actions are blocked during human takeover." +
        HUMAN_HELP_RULE,
      inputSchema: z.object({
        action: z.enum([
          "status",
          "list_apps",
          "list_windows",
          "snapshot",
          "find",
          "get",
          "click",
          "double_click",
          "right_click",
          "type",
          "set_value",
          "clear",
          "press",
          "focus",
          "focus_window",
          "launch",
          "close_app",
        ]),
        app: z.string().min(1).optional(),
        windowId: z.string().min(1).optional(),
        root: z.string().min(1).optional(),
        ref: z.string().min(1).optional(),
        role: z.string().min(1).optional(),
        name: z.string().min(1).optional(),
        text: z.string().optional(),
        property: z
          .enum(["text", "value", "title", "bounds", "role", "states"])
          .optional(),
        keys: z.string().min(1).optional(),
        interactive: z.boolean().optional(),
        compact: z.boolean().optional(),
        headed: z.boolean().optional(),
      }),
    },
    (input) =>
      runAgentCliTool({
        userId,
        tool: "desktop_ui",
        build: () => buildUiCommand(input),
        timeoutMs: 30_000,
        emptyOutputMessage: `Completed UI ${input.action}.`,
      })
  )

  server.registerTool(
    "request_human",
    {
      title: "Ask the human for help",
      description:
        "Ask the user to finish a 2FA, captcha, SSO, push, or passkey challenge on this desktop. Relay the returned message unchanged. Do not guess, do not click resend, and do not sign in again. reason is shown on /desktop after URLs are stripped, and stored for audit.",
      inputSchema: z.object({
        reason: z.string().max(2000),
        kind: z.enum(["2fa", "captcha", "sso", "push", "passkey"]),
      }),
    },
    async ({ reason, kind }, ctx: ServerContext) => {
      if (!userId) {
        return {
          isError: true,
          content: [{ type: "text", text: "Missing authenticated user ID." }],
        }
      }

      const quota = await rejectIfOverDailyQuota(
        userId,
        "request_human",
        "request human help"
      )
      if (quota) {
        return {
          isError: true,
          content: [{ type: "text", text: quota }],
        }
      }

      const echoed = ctx.mcpReq.requestState<{ requestId: string }>()
      const echoedId = echoed?.requestId ?? null
      let saved: {
        request: { id: string; kind: typeof kind; pageUrl: string }
        desktopId: string
        created: boolean
        auditSummary: string | null
      }
      if (echoedId) {
        const loaded = await loadHelpContext(userId, echoedId)
        if (!loaded.request || !loaded.desktop) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: "Unknown help request. Call request_human again.",
              },
            ],
          }
        }
        saved = {
          request: loaded.request,
          desktopId: loaded.desktop.id,
          created: false,
          auditSummary: null,
        }
      } else {
        const row = await ensureDesktopRow(userId)
        const location =
          row.status === "running" && row.sandboxId
            ? await readOpenPage(row.sandboxId)
            : { pageUrl: "", tabKey: "" }
        const created = await saveHelpRequest({
          userId,
          kind,
          reason: boundReason(reason),
          pageUrl: location.pageUrl,
          tabKey: location.tabKey,
        })
        saved = created
        if (created.created && created.auditSummary) {
          await recordAuditEvent({
            desktopId: created.desktopId,
            userId,
            actor: "agent",
            tool: "human.help.request",
            summary: created.auditSummary,
          })
        }
      }

      const payload = buildRequestHumanPayload({
        id: saved.request.id,
        kind: saved.request.kind,
        pageUrl: saved.request.pageUrl,
        desktopUrl: new URL(
          "/desktop",
          publicEnv.NEXT_PUBLIC_APP_URL
        ).toString(),
      })
      const template = {
        content: [
          { type: "text" as const, text: JSON.stringify(payload, null, 2) },
        ],
      }
      const codeSchema = z.object({
        code: z.string().min(4).max(32).describe("Sign-in code"),
      })
      const view = inputResponse(ctx.mcpReq.inputResponses, "code")
      const accepted = acceptedContent(
        ctx.mcpReq.inputResponses,
        "code",
        codeSchema
      )
      if (saved.request.kind === "2fa" && accepted?.code) {
        const loaded = await loadHelpContext(userId, saved.request.id)
        return submitHelpCode({
          userId,
          requestId: saved.request.id,
          code: accepted.code,
          loaded,
        })
      }
      if (view.kind === "elicit") return template
      if (
        saved.request.kind === "2fa" &&
        codeState &&
        clientSupportsFormElicitation(server.server.getClientCapabilities()) &&
        view.kind === "missing"
      ) {
        return inputRequired({
          inputRequests: {
            code: inputRequired.elicit({
              message: payload.message,
              requestedSchema: codeSchema,
            }),
          },
          requestState: await codeState.mint(
            { requestId: saved.request.id },
            ctx
          ),
        })
      }
      return template
    }
  )

  server.registerTool(
    "check_human_status",
    {
      title: "Check a human help request",
      description:
        "Return pending, resolved, declined, or expired for one help request. A declined request may include a note from the user. The call returns immediately. Poll again. Do not guess, resend, or sign in again while it is pending.",
      inputSchema: z.object({
        requestId: z.string().min(1).max(80),
      }),
    },
    async ({ requestId }) => {
      if (!userId) {
        return {
          isError: true,
          content: [{ type: "text", text: "Missing authenticated user ID." }],
        }
      }
      const quota = await rejectIfOverDailyQuota(
        userId,
        "check_human_status",
        "check human status"
      )
      if (quota) {
        return { isError: true, content: [{ type: "text", text: quota }] }
      }
      const loaded = await loadHelpContext(userId, requestId)
      const probed =
        loaded.desktop?.status === "running" && loaded.desktop.sandboxId
          ? await readOpenPage(loaded.desktop.sandboxId)
          : null
      const current = probed?.pageUrl ? probed : null
      const decision = decideStatus({
        request: loaded.request,
        current,
      })
      if (!decision.ok) {
        return {
          isError: true,
          content: [{ type: "text", text: decision.message }],
        }
      }
      if (decision.nextStatus) {
        await setHelpStatus(decision.requestId, decision.nextStatus)
      }
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                requestId: decision.requestId,
                status: decision.status,
                ...(decision.status === "declined" &&
                loaded.request?.resolutionNote
                  ? { note: loaded.request.resolutionNote }
                  : {}),
              },
              null,
              2
            ),
          },
        ],
      }
    }
  )

  server.registerTool(
    "submit_code",
    {
      title: "Submit a verification code",
      description:
        "Type a 2FA code for one pending request_human id, and only when that same page and tab are still open. The code is not written to the audit log. Do not retry, resend, or sign in again.",
      inputSchema: z.object({
        requestId: z.string().min(1).max(80),
        code: z.string().min(1).max(64),
      }),
    },
    async ({ requestId, code }) => {
      if (!userId) {
        return {
          isError: true,
          content: [{ type: "text", text: "Missing authenticated user ID." }],
        }
      }
      const loaded = await loadHelpContext(userId, requestId)
      return submitHelpCode({ userId, requestId, code, loaded })
    }
  )

  return server
})

async function submitHelpCode(input: {
  userId: string
  requestId: string
  code: string
  loaded: Awaited<ReturnType<typeof loadHelpContext>>
}) {
  const { userId, requestId, code, loaded } = input
  if (!loaded.request) {
    return {
      isError: true,
      content: [
        {
          type: "text" as const,
          text: "Unknown help request. Call request_human again.",
        },
      ],
    }
  }
  const target = await resolveTargetDesktop(
    userId,
    "submit_code",
    "submit code",
    true
  )
  if (!target.ok) {
    return {
      isError: true,
      content: [
        { type: "text" as const, text: scrubbed(target.message, code) },
      ],
    }
  }
  const current = await readOpenPage(target.sandboxId)
  if (!current.pageUrl) {
    return {
      isError: true,
      content: [
        {
          type: "text" as const,
          text: "The page could not be read. Do not retry or resend. Call check_human_status.",
        },
      ],
    }
  }
  let plan = decideSubmit({
    request: loaded.request,
    pending: loaded.pending,
    current,
    code,
  })
  if (plan.typeCode) {
    let typed: "typed" | "page-mismatch" | "no-field" | "failed" = "failed"
    try {
      const result = await desktopRuntime.run(
        target.sandboxId,
        buildTypeCodeCommand(),
        {
          stdin: plan.typeCode,
          timeoutMs: 20_000,
          envs: { SCORCI_PAGE_URL: loaded.request.pageUrl },
        }
      )
      typed = interpretTypeResult(result.exitCode, result.stderr)
    } catch {
      typed = "failed"
    }
    plan = planAfterType(typed)
  }
  if (plan.nextStatus) {
    await setHelpStatus(requestId, plan.nextStatus)
  }
  const summary = plan.auditSummary ? scrubCode(plan.auditSummary, code) : null
  if (summary) {
    await recordAuditEvent({
      desktopId: target.desktopId,
      userId,
      actor: "agent",
      tool: "human.help.code",
      summary,
      status: plan.isError ? "error" : "ok",
    })
  } else if (plan.auditSummary) {
    await recordAuditEvent({
      desktopId: target.desktopId,
      userId,
      actor: "agent",
      tool: "human.help.code",
      summary: "code submit failed",
      status: "error",
    })
  }
  return {
    isError: plan.isError,
    content: [{ type: "text" as const, text: scrubbed(plan.message, code) }],
  }
}

function scrubbed(text: string, code: string): string {
  return (
    scrubCode(text, code) ??
    "The code was not typed. Do not retry or resend. Call request_human if the page changed."
  )
}

export const handleMcpRequest = requireMcpAuth(
  auth,
  async (request, claims) => {
    const userId = claims.sub
    if (!userId) {
      return Response.json(
        {
          error: "invalid_token",
          error_description: "Access token missing subject claim",
        },
        { status: 401 }
      )
    }

    const scopes =
      typeof claims.scope === "string"
        ? claims.scope.split(" ").filter(Boolean)
        : []

    return mcpHttpHandler.fetch(request, {
      authInfo: {
        token: "",
        clientId: String(claims.client_id ?? claims.azp ?? "mcp-client"),
        scopes,
        extra: { userId },
      },
    })
  },
  {
    resource: mcpResourceUrl,
  }
)
