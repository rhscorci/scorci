import { randomUUID } from "node:crypto"
import { writeFileSync } from "node:fs"

import { eq } from "drizzle-orm"

import { DEMO_LAST_FILE, readLastDemo } from "@/lib/demo-last"
import { db } from "@/server/db"
import { desktop } from "@/server/db/schema"
import { user } from "@/server/db/auth-schema"
import { buildBrowserCommand } from "@/server/lib/agent-tools"
import { mutationGate } from "@/server/lib/human-help"
import { getDesktopRuntime } from "@/server/lib/desktop-runtime"
import {
  pauseDesktop,
  recordAuditEvent,
  setTakeoverState,
  startOrResumeDesktop,
} from "@/server/routes/desktop/service"

/*
 * Public live demo. One persistent desktop owned by a system account runs a fixed
 * script through the same runtime and agent commands the MCP tools use: resume,
 * shell, browser open, page read, screenshot, pause. Visitors cannot type anything,
 * only one run happens at a time (everyone watching joins it), and runs are capped
 * per day and per address, so the cost stays a few desktop-seconds per run.
 */

const DEMO_EMAIL = "demo@scorci.cloud"
const DEMO_URL = "https://example.com"
const DAILY_LIMIT = Number(process.env.DEMO_DAILY_LIMIT || 60)
const PER_IP_LIMIT = Number(process.env.DEMO_PER_IP_LIMIT || 4)

export type DemoStep = {
  key: string
  tool: string
  label: string
  status: "pending" | "running" | "ok" | "error"
  output?: string
  ms?: number
}

export type DemoRun = {
  id: string
  startedAt: string
  finishedAt?: string
  status: "running" | "done" | "error"
  sandboxId?: string
  runNumber?: number
  screenshot?: string
  steps: DemoStep[]
  error?: string
}

const STEPS: Array<Pick<DemoStep, "key" | "tool" | "label">> = [
  { key: "resume", tool: "desktop.start", label: "Wake the desktop" },
  { key: "shell", tool: "desktop_shell", label: "Run a shell command" },
  { key: "open", tool: "desktop_browser", label: `Open ${DEMO_URL} in Chrome` },
  { key: "read", tool: "desktop_browser", label: "Read the page" },
  { key: "shot", tool: "desktop_screenshot", label: "Take a screenshot" },
  { key: "take", tool: "human.takeover", label: "A human takes control" },
  {
    key: "blocked",
    tool: "desktop_click",
    label: "The agent tries to click and is refused",
  },
  { key: "release", tool: "human.release", label: "Control is handed back" },
  {
    key: "pause",
    tool: "desktop.pause",
    label: "Pause, keeping disk and memory",
  },
]

type Store = {
  current: DemoRun | null
  last: DemoRun | null
  day: string
  count: number
  perIp: Map<string, number>
  userId: string | null
}
const g = globalThis as typeof globalThis & { __scorciDemo?: Store }
const store: Store = (g.__scorciDemo ??= {
  current: null,
  last: null,
  day: "",
  count: 0,
  perIp: new Map(),
  userId: null,
})

// The latest finished run survives a restart, so /demo always has a real run to show.
if (!store.last) store.last = readLastDemo()

function today() {
  return new Date().toISOString().slice(0, 10)
}

async function demoUserId(): Promise<string> {
  if (store.userId) return store.userId
  const [found] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, DEMO_EMAIL))
    .limit(1)
  if (found) return (store.userId = found.id)
  const id = randomUUID()
  await db
    .insert(user)
    .values({
      id,
      name: "Scorci demo",
      email: DEMO_EMAIL,
      emailVerified: true,
    })
    .onConflictDoNothing()
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, DEMO_EMAIL))
    .limit(1)
  return (store.userId = row.id)
}

const clip = (text: string, max = 900) =>
  text.length > max ? `${text.slice(0, max)}\n…` : text

async function execute(run: DemoRun) {
  const runtime = getDesktopRuntime()
  const userId = await demoUserId()
  let desktopId = ""
  let sandboxId = ""

  const step = async (key: string, fn: () => Promise<string>) => {
    const s = run.steps.find((x) => x.key === key)!
    s.status = "running"
    const t0 = Date.now()
    try {
      s.output = clip(await fn())
      s.status = "ok"
    } catch (error) {
      s.status = "error"
      s.output = error instanceof Error ? error.message : String(error)
      throw error
    } finally {
      s.ms = Date.now() - t0
    }
  }
  const shell = async (command: string, timeoutMs = 30_000) => {
    const r = await runtime.run(sandboxId, command, { timeoutMs })
    if (r.exitCode !== 0)
      throw new Error(r.stderr || r.stdout || `exit ${r.exitCode}`)
    return r.stdout.trim()
  }
  const agent = async (summary: string, tool: string) =>
    recordAuditEvent({ desktopId, userId, actor: "agent", tool, summary })

  try {
    await step("resume", async () => {
      const started = await startOrResumeDesktop(userId)
      if (!started.ok) throw new Error(started.message)
      const d = started.data.desktop
      if (!d?.sandboxId)
        throw new Error("The desktop did not report a sandbox.")
      desktopId = d.id
      sandboxId = d.sandboxId
      run.sandboxId = sandboxId
      return `running · sandbox ${sandboxId}`
    })

    await step("shell", async () => {
      // The counter lives on the desktop's own disk: it only grows if the disk survives between runs.
      const out = await shell(
        'f="$HOME/.scorci-demo-runs"; n=$(( $(cat "$f" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$f"; ' +
          'echo "demo run #$n on this desktop"; echo "user: $(whoami)"; uname -sr; ' +
          'echo "disk: $(df -h / | awk \'NR==2{print $3" used of "$2}\')"'
      )
      run.runNumber = Number(/#(\d+)/.exec(out)?.[1] || 0) || undefined
      await agent("demo: shell", "desktop_shell")
      return `$ echo "demo run #$n" …\n${out}`
    })

    await step("open", async () => {
      const built = buildBrowserCommand({ action: "open", url: DEMO_URL })
      const out = await shell(built.command, 60_000)
      await agent(built.summary, "desktop_browser")
      return out
    })

    await step("read", async () => {
      const built = buildBrowserCommand({
        action: "snapshot",
        compact: true,
        interactive: false,
      })
      const out = await shell(built.command, 30_000)
      await agent(built.summary, "desktop_browser")
      return out
    })

    await step("shot", async () => {
      const png = await runtime.screenshot(sandboxId)
      run.screenshot = `data:image/png;base64,${png}`
      await agent("screenshot", "desktop_screenshot")
      return "1920×1080 PNG of the desktop display, shown below."
    })

    // Takeover: the same lock and the same gate the MCP tools pass through.
    await step("take", async () => {
      const d = await setTakeoverState(userId, true)
      if (!d.desktop?.takeoverActive)
        throw new Error("Takeover did not engage.")
      return "takeover active · the owner holds mouse and keyboard; agent input is locked"
    })
    await step("blocked", async () => {
      const [row] = await db
        .select()
        .from(desktop)
        .where(eq(desktop.userId, userId))
        .limit(1)
      const gate = mutationGate({
        tool: "desktop_click",
        writes: true,
        takeoverActive: Boolean(row?.takeoverActive),
        pendingHelp: 0,
      })
      if (gate.allow) throw new Error("The click was not blocked.")
      await recordAuditEvent({
        desktopId,
        userId,
        actor: "agent",
        tool: "desktop_click",
        summary: "blocked (click 960,540): human takeover active",
        status: "blocked",
      })
      return `desktop_click(960, 540) → refused\n"${gate.message}"`
    })
    await step("release", async () => {
      const d = await setTakeoverState(userId, false)
      if (d.desktop?.takeoverActive)
        throw new Error("Control was not released.")
      return "takeover released · the agent can act again"
    })
  } catch (error) {
    run.status = "error"
    run.error = error instanceof Error ? error.message : String(error)
  }

  // Never leave the demo desktop locked, and always put it back to sleep, even after a failed step.
  try {
    await setTakeoverState(userId, false)
  } catch {}
  try {
    await step("pause", async () => {
      const paused = await pauseDesktop(userId, null, {
        actor: "system",
        summary: "demo finished: paused",
      })
      if (!paused.ok) throw new Error(paused.message)
      return "paused · resumes with the same tabs, files and memory"
    })
  } catch {
    if (run.status !== "error") run.status = "error"
  }

  for (const s of run.steps) if (s.status === "pending") s.status = "error"
  if (run.status === "running") run.status = "done"
  run.finishedAt = new Date().toISOString()
  store.last = run
  store.current = null
  try {
    writeFileSync(DEMO_LAST_FILE, JSON.stringify(run))
  } catch {}
}

export type StartResult =
  | { ok: true; run: DemoRun; joined: boolean }
  | {
      ok: false
      code: "DEMO_DAILY_LIMIT" | "DEMO_IP_LIMIT"
      message: string
      last: DemoRun | null
    }

export function startDemo(ip: string): StartResult {
  if (store.current) return { ok: true, run: store.current, joined: true }
  if (store.day !== today()) {
    store.day = today()
    store.count = 0
    store.perIp.clear()
  }
  if (store.count >= DAILY_LIMIT) {
    return {
      ok: false,
      code: "DEMO_DAILY_LIMIT",
      message:
        "Today's live runs are used up. The latest run is shown below; a new one opens tomorrow (UTC).",
      last: store.last,
    }
  }
  const used = store.perIp.get(ip) ?? 0
  if (used >= PER_IP_LIMIT) {
    return {
      ok: false,
      code: "DEMO_IP_LIMIT",
      message:
        "You've watched a few runs already today. The latest run is shown below.",
      last: store.last,
    }
  }
  store.count += 1
  store.perIp.set(ip, used + 1)
  const run: DemoRun = {
    id: randomUUID(),
    startedAt: new Date().toISOString(),
    status: "running",
    steps: STEPS.map((s) => ({ ...s, status: "pending" })),
  }
  store.current = run
  void execute(run)
  return { ok: true, run, joined: false }
}

export function getDemo(id: string): DemoRun | null {
  if (store.current?.id === id) return store.current
  if (store.last?.id === id) return store.last
  return null
}

export function lastDemo(): DemoRun | null {
  return store.current ?? store.last
}
