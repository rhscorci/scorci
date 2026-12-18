export type HandoffKind = "2fa" | "captcha" | "sso" | "push" | "passkey"

export type HandoffNotice = {
  id: string
  kind: HandoffKind
  host: string
  reason: string | null
  activity: string | null
  createdAt: string
  expiresAt: string | null
}

export type HandoffState =
  | { phase: "idle" }
  | {
      phase: "open"
      notice: HandoffNotice
      headline: string
      activity: string | null
      deadlineLabel: string | null
      secret: boolean
      secretNote: string | null
    }

const SECRET_KINDS = new Set<HandoffKind>(["2fa", "passkey", "sso"])

const KIND_LABEL: Record<HandoffKind, string> = {
  "2fa": "a sign-in code",
  captcha: "a captcha",
  sso: "a single sign-on prompt",
  push: "a push approval",
  passkey: "a passkey prompt",
}

export const SECRET_HANDOFF_NOTE =
  "Taking control pauses display screenshots and browser or UI reads until you hand the desktop back. Before you take control, the agent can still see the page. Clicks and typing stay blocked the whole time you hold control."

export function handoffState(
  pending: readonly HandoffNotice[],
  now: Date = new Date()
): HandoffState {
  const open = pending.slice().sort((a, b) => {
    const delta =
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    if (delta !== 0) return delta
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })[0]
  if (!open) return { phase: "idle" }
  const secret = SECRET_KINDS.has(open.kind)
  const reason = open.reason?.trim()
  return {
    phase: "open",
    notice: open,
    headline: reason
      ? `Agent needs you: ${reason}`
      : `Agent needs you: ${KIND_LABEL[open.kind]} at ${open.host}`,
    activity: open.activity,
    deadlineLabel: deadlineLabel(open.expiresAt, now),
    secret,
    secretNote: secret ? SECRET_HANDOFF_NOTE : null,
  }
}

function deadlineLabel(expiresAt: string | null, now: Date): string | null {
  if (!expiresAt) return null
  const ends = new Date(expiresAt).getTime()
  if (Number.isNaN(ends)) return null
  const left = ends - now.getTime()
  if (left <= 0) return "Timed out"
  const seconds = Math.ceil(left / 1000)
  if (seconds < 60) return `Times out in ${seconds}s`
  const minutes = Math.ceil(seconds / 60)
  return `Times out in ${minutes}m`
}

export function handoffDocumentTitle(open: boolean, base: string): string {
  return open ? `⏸ needs you · ${base}` : base
}

export function handoffAlert(input: {
  previous: HandoffState
  next: HandoffState
  tabHidden: boolean
  permission: NotificationPermission
}): { title: string; body: string } | null {
  if (input.permission !== "granted") return null
  if (!input.tabHidden) return null
  if (input.next.phase !== "open") return null
  if (
    input.previous.phase === "open" &&
    input.previous.notice.id === input.next.notice.id
  ) {
    return null
  }
  return {
    title: "Scorci needs you",
    body: input.next.headline,
  }
}

export type AuditTapeCard = {
  card: true
  outcome: "requested" | "resolved" | "declined"
  title: string
  detail: string
  durationLabel: string | null
}

export function presentHandoffAudit(entry: {
  tool: string
  summary: string
}): AuditTapeCard | { card: false } {
  const outcome =
    entry.tool === "human.help.request"
      ? "requested"
      : entry.tool === "human.help.resolved"
        ? "resolved"
        : entry.tool === "human.help.declined"
          ? "declined"
          : null
  if (!outcome) return { card: false }
  const duration = entry.summary.match(/duration=(\d+s|\d+m(?: \d+s)?)/)
  const detail = entry.summary
    .replace(/\s*duration=\d+s|\s*duration=\d+m(?: \d+s)?/g, "")
    .replace(/\s+/g, " ")
    .trim()
  const title =
    outcome === "requested"
      ? "Asked for help"
      : outcome === "resolved"
        ? "Handed back"
        : "Declined"
  return {
    card: true,
    outcome,
    title,
    detail,
    durationLabel: duration?.[1] ?? null,
  }
}
