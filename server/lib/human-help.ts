export const HELP_KINDS = ["2fa", "captcha", "sso", "push", "passkey"] as const

export type HelpKind = (typeof HELP_KINDS)[number]

export type HelpStatus = "pending" | "resolved" | "expired" | "declined"

export type HelpRequest = {
  id: string
  desktopId: string
  userId: string
  kind: HelpKind
  reason: string | null
  pageUrl: string
  tabKey: string
  status: HelpStatus
  resolutionNote: string | null
  createdAt: Date
}

export type PageLocation = {
  pageUrl: string
  tabKey: string
}

export const TAKEOVER_BLOCK_MESSAGE =
  "Human takeover is active on this desktop. Wait until the user releases control in /desktop."

export const HELP_WAIT_MESSAGE =
  "A human help request is pending. Wait for the user. Do not retry, resend, or re-login. Call check_human_status."

const HELP_LOCK_EXEMPT_TOOLS = new Set([
  "request_human",
  "check_human_status",
  "submit_code",
])

const CHALLENGE_TEXT: { kind: HelpKind; pattern: RegExp }[] = [
  {
    kind: "captcha",
    pattern:
      /google\.com\/recaptcha|hcaptcha\.com|challenges\.cloudflare\.com|cf-turnstile|turnstile\/v0/i,
  },
  {
    kind: "2fa",
    pattern: /autocomplete\s*=\s*["']one-time-code["']/i,
  },
  { kind: "passkey", pattern: /webauthn|public-key/i },
]

const CHALLENGE_URL: { kind: HelpKind; pattern: RegExp }[] = [
  {
    kind: "captcha",
    pattern: /recaptcha|hcaptcha|challenges\.cloudflare\.com|turnstile/i,
  },
  { kind: "passkey", pattern: /passkey|webauthn/i },
  {
    kind: "2fa",
    pattern: /\/(mfa|2fa|otp|totp|two-factor|two_factor|signin\/challenge)\b/i,
  },
  { kind: "push", pattern: /push-approv|number-match|verify-device/i },
  {
    kind: "sso",
    pattern:
      /login\.microsoftonline\.com|\/saml(?:\/|$)|\/sso(?:\/|$)|okta\.com/i,
  },
]

export function detectHumanChallenge(input: {
  url?: string
  text?: string
}): HelpKind | null {
  const text = input.text ?? ""
  const url = input.url ?? ""
  for (const rule of CHALLENGE_TEXT) {
    if (rule.pattern.test(text)) return rule.kind
  }
  for (const rule of CHALLENGE_URL) {
    if (rule.pattern.test(url)) return rule.kind
  }
  return null
}

export function challengeHint(kind: HelpKind): string {
  return `This page looks like a ${kind} challenge. Do not guess, click resend, or sign in again. Call request_human with kind "${kind}".`
}

export function withChallengeHint(text: string, kind: HelpKind | null): string {
  if (!kind) return text
  const hint = challengeHint(kind)
  if (text.includes(hint)) return text
  return text ? `${text}\n\n${hint}` : hint
}

const KIND_LABEL: Record<HelpKind, string> = {
  "2fa": "a sign-in code",
  captcha: "a captcha",
  sso: "a single sign-on prompt",
  push: "a push approval",
  passkey: "a passkey prompt",
}

const REASON_MAX = 500

export function isHelpKind(value: string): value is HelpKind {
  return (HELP_KINDS as readonly string[]).includes(value)
}

export function isHelpLockExempt(tool: string): boolean {
  return HELP_LOCK_EXEMPT_TOOLS.has(tool)
}

export function mutationGate(input: {
  tool: string
  writes: boolean
  takeoverActive: boolean
  pendingHelp: number
}): { allow: true } | { allow: false; message: string } {
  if (!input.writes) return { allow: true }
  if (input.takeoverActive) {
    return { allow: false, message: TAKEOVER_BLOCK_MESSAGE }
  }
  if (input.pendingHelp > 0 && !isHelpLockExempt(input.tool)) {
    return { allow: false, message: HELP_WAIT_MESSAGE }
  }
  return { allow: true }
}

export function boundReason(reason: string): string | null {
  const trimmed = reason.replace(/\s+/g, " ").trim()
  if (!trimmed) return null
  return trimmed.slice(0, REASON_MAX)
}

export function canonicalPageUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (!/^https?:\/\/\S+$/i.test(trimmed)) return null
  try {
    const url = new URL(trimmed)
    if (url.protocol !== "http:" && url.protocol !== "https:") return null
    url.hash = ""
    url.username = ""
    url.password = ""
    url.hostname = url.hostname.toLowerCase()
    if (
      (url.protocol === "http:" && url.port === "80") ||
      (url.protocol === "https:" && url.port === "443")
    ) {
      url.port = ""
    }
    return url.toString()
  } catch {
    return null
  }
}

export function siteHost(pageUrl: string): string {
  const canonical = canonicalPageUrl(pageUrl)
  if (!canonical) return "this desktop"
  try {
    return new URL(canonical).hostname
  } catch {
    return "this desktop"
  }
}

const SECRET_HELP_KINDS = new Set<HelpKind>(["2fa", "passkey", "sso"])

const OBSERVATION_TOOLS = new Set([
  "desktop_screenshot",
  "desktop_browser",
  "desktop_ui",
])

export function isSecretHelpKind(kind: HelpKind): boolean {
  return SECRET_HELP_KINDS.has(kind)
}

export const OBSERVATION_PAUSED_MESSAGE =
  "Watching is paused while a person is at the desktop for a sign-in. Hand the desktop back to look again."

export function observationPause(input: {
  tool: string
  takeoverActive: boolean
  pendingKinds: readonly HelpKind[]
}): { pause: true; message: string } | { pause: false } {
  if (!input.takeoverActive) return { pause: false }
  if (!OBSERVATION_TOOLS.has(input.tool)) return { pause: false }
  if (!input.pendingKinds.some((kind) => isSecretHelpKind(kind))) {
    return { pause: false }
  }
  return { pause: true, message: OBSERVATION_PAUSED_MESSAGE }
}

export function displayReason(reason: string | null): string | null {
  if (!reason) return null
  const stripped = reason
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180)
  return stripped || null
}

export type HelpAuditHint = {
  tool: string
  summary: string
  createdAt: Date
}

export function activityForHelp(
  requestCreatedAt: Date,
  audits: readonly HelpAuditHint[]
): string | null {
  const prior = audits
    .filter((row) => row.createdAt.getTime() <= requestCreatedAt.getTime())
    .filter((row) => !row.tool.startsWith("human.help"))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
  const summary = prior[0]?.summary.replace(/\s+/g, " ").trim()
  if (!summary) return null
  return summary.slice(0, 180)
}

export function formatHeldDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return rest ? `${minutes}m ${rest}s` : `${minutes}m`
}

export type PublicHelpNotice = {
  id: string
  kind: HelpKind
  host: string
  reason: string | null
  activity: string | null
  createdAt: string
  expiresAt: string | null
}

export function publicHelpNotices(
  rows: readonly HelpRequest[],
  audits: readonly HelpAuditHint[] = []
): PublicHelpNotice[] {
  return pendingInOrder(rows).map((row) => ({
    id: row.id,
    kind: row.kind,
    host: siteHost(row.pageUrl),
    reason: displayReason(row.reason),
    activity: activityForHelp(row.createdAt, audits),
    createdAt: row.createdAt.toISOString(),
    expiresAt: null,
  }))
}

export function clientSupportsFormElicitation(capabilities: unknown): boolean {
  if (!capabilities || typeof capabilities !== "object") return false
  const elicitation = (capabilities as { elicitation?: unknown }).elicitation
  if (
    !elicitation ||
    typeof elicitation !== "object" ||
    Array.isArray(elicitation)
  ) {
    return false
  }
  const record = elicitation as Record<string, unknown>
  const keys = Object.keys(record)
  if (keys.length === 0) return true
  return Object.hasOwn(record, "form")
}

function tabKeyFromJson(trimmed: string): string | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return null
  }
  const rows = Array.isArray(parsed)
    ? parsed
    : parsed &&
        typeof parsed === "object" &&
        Array.isArray((parsed as { tabs?: unknown }).tabs)
      ? (parsed as { tabs: unknown[] }).tabs
      : null
  if (!rows) return null
  for (const row of rows) {
    if (!row || typeof row !== "object") continue
    const record = row as Record<string, unknown>
    const active = Boolean(record.active || record.current || record.selected)
    if (!active) continue
    if (typeof record.index === "number" && Number.isInteger(record.index)) {
      return `index:${record.index}`
    }
    if (typeof record.id === "string" && record.id.trim()) {
      return `id:${record.id.trim()}`
    }
    if (typeof record.targetId === "string" && record.targetId.trim()) {
      return `id:${record.targetId.trim()}`
    }
  }
  return null
}

function tabKeyFromText(trimmed: string): string | null {
  const lines = trimmed.split(/\r?\n/).map((line) => line.trim())
  const activeLine =
    lines.find((line) => /\((?:active|current)\)/i.test(line)) ??
    lines.find((line) => line.startsWith("→")) ??
    lines.find((line) => line.startsWith("*")) ??
    null
  if (!activeLine) return null
  const bracket = activeLine.match(/\[(\d+)\]/)
  if (bracket) return `index:${bracket[1]}`
  const leading = activeLine.match(/^(?:[*→]\s*)?(\d+)\b/)
  if (leading) return `index:${leading[1]}`
  return null
}

export function parseActiveTabKey(tabsStdout: string): string | null {
  const trimmed = tabsStdout.trim()
  if (!trimmed) return null
  return tabKeyFromJson(trimmed) ?? tabKeyFromText(trimmed)
}

export function captureLocation(
  urlStdout: string,
  tabsStdout: string
): PageLocation {
  const pageUrl = canonicalPageUrl(urlStdout) ?? ""
  const tabKey = parseActiveTabKey(tabsStdout) ?? (pageUrl ? "unspecified" : "")
  return { pageUrl, tabKey }
}

export function renderHelpMessage(input: {
  kind: HelpKind
  pageUrl: string
  desktopUrl: string
}): string {
  const host = siteHost(input.pageUrl)
  const lines = [
    `This desktop is waiting on ${KIND_LABEL[input.kind]} at ${host}.`,
    `Open ${input.desktopUrl} to take over the desktop and finish it.`,
  ]
  if (input.kind === "2fa") {
    lines.push(
      "You can also reply with the code and the agent will type it on this same page."
    )
  }
  lines.push(
    "The agent will wait. It will not resend, retry, or sign in again."
  )
  return lines.join("\n")
}

export function auditSummaryForHelpRequest(
  kind: HelpKind,
  pageUrl: string
): string {
  return `help requested kind=${kind} host=${siteHost(pageUrl)}`
}

export function buildRequestHumanPayload(input: {
  id: string
  kind: HelpKind
  pageUrl: string
  desktopUrl: string
}): { requestId: string; status: "pending"; message: string } {
  return {
    requestId: input.id,
    status: "pending",
    message: renderHelpMessage(input),
  }
}

export function pendingInOrder(rows: readonly HelpRequest[]): HelpRequest[] {
  return rows
    .filter((row) => row.status === "pending")
    .slice()
    .sort((a, b) => {
      const delta = a.createdAt.getTime() - b.createdAt.getTime()
      if (delta !== 0) return delta
      if (a.id < b.id) return -1
      if (a.id > b.id) return 1
      return 0
    })
}

function locationKey(pageUrl: string, tabKey: string): string {
  const page = canonicalPageUrl(pageUrl) ?? ""
  const tab = tabKey.trim() || (page ? "unspecified" : "")
  return `${page}\n${tab}`
}

export function planHelpRequest(input: {
  desktopId: string
  userId: string
  kind: HelpKind
  reason: string | null
  pageUrl: string
  tabKey: string
  pending: readonly HelpRequest[]
  now: Date
  newId: string
}): { request: HelpRequest; created: boolean; auditSummary: string | null } {
  const pageUrl = canonicalPageUrl(input.pageUrl) ?? ""
  const tabKey = input.tabKey.trim() || (pageUrl ? "unspecified" : "")
  const key = locationKey(pageUrl, tabKey)
  const existing = pendingInOrder(input.pending).find(
    (row) =>
      row.kind === input.kind && locationKey(row.pageUrl, row.tabKey) === key
  )
  if (existing) {
    return { request: existing, created: false, auditSummary: null }
  }

  const request: HelpRequest = {
    id: input.newId,
    desktopId: input.desktopId,
    userId: input.userId,
    kind: input.kind,
    reason: input.reason,
    pageUrl,
    tabKey,
    status: "pending",
    resolutionNote: null,
    createdAt: input.now,
  }
  return {
    request,
    created: true,
    auditSummary: auditSummaryForHelpRequest(input.kind, pageUrl),
  }
}

export const CODE_SUBMITTED_AUDIT = "code submitted"

export const STALE_CODE_MESSAGE =
  "The page changed. Request a fresh code with request_human."

export const QUEUE_WAIT_MESSAGE =
  "An earlier help request is still pending. Wait for it before sending a code."

const CODE_PATTERN = /^[A-Za-z0-9-]{4,32}$/

export function boundCode(code: string): string | null {
  const trimmed = code.trim()
  if (!CODE_PATTERN.test(trimmed)) return null
  return trimmed
}

export function samePage(stored: PageLocation, current: PageLocation): boolean {
  const storedUrl = canonicalPageUrl(stored.pageUrl) ?? ""
  const currentUrl = canonicalPageUrl(current.pageUrl) ?? ""
  if (!storedUrl || !currentUrl) return false
  const storedTab = stored.tabKey.trim() || "unspecified"
  const currentTab = current.tabKey.trim() || "unspecified"
  return storedUrl === currentUrl && storedTab === currentTab
}

export function resolvedHelpAudit(
  kind: HelpKind,
  pageUrl: string,
  held?: string | null
): string {
  const line = `help resolved kind=${kind} host=${siteHost(pageUrl)}`
  return held ? `${line} duration=${held}` : line
}

export function declinedHelpAudit(
  kind: HelpKind,
  pageUrl: string,
  held: string | null,
  note: string | null
): string {
  const line = `help declined kind=${kind} host=${siteHost(pageUrl)}`
  const withHeld = held ? `${line} duration=${held}` : line
  const clean = note?.replace(/\s+/g, " ").trim().slice(0, 180)
  return clean ? `${withHeld} note=${clean}` : withHeld
}

export type SubmitPlan = {
  typeCode: string | null
  nextStatus: HelpStatus | null
  auditSummary: string | null
  message: string
  isError: boolean
}

export function decideSubmit(input: {
  request: HelpRequest | null
  pending: readonly HelpRequest[]
  current: PageLocation
  code: string
}): SubmitPlan {
  if (!input.request || input.request.status !== "pending") {
    const status = input.request?.status
    return {
      typeCode: null,
      nextStatus: null,
      auditSummary: null,
      isError: true,
      message:
        status === "resolved"
          ? "This help request is already resolved."
          : status === "declined"
            ? "The user declined this help request."
            : status === "expired"
              ? "This help request expired. Call request_human again."
              : "Unknown help request. Call request_human again.",
    }
  }

  const head = pendingInOrder(input.pending)[0]
  if (!head || head.id !== input.request.id) {
    return {
      typeCode: null,
      nextStatus: null,
      auditSummary: null,
      isError: true,
      message: QUEUE_WAIT_MESSAGE,
    }
  }

  if (input.request.kind !== "2fa") {
    return {
      typeCode: null,
      nextStatus: null,
      auditSummary: null,
      isError: true,
      message:
        "This help request is not a sign-in code. Finish it from /desktop.",
    }
  }

  const code = boundCode(input.code)
  if (!code) {
    return {
      typeCode: null,
      nextStatus: null,
      auditSummary: "code submit rejected",
      isError: true,
      message: "That code cannot be typed. Ask the user for a new one.",
    }
  }

  if (
    !samePage(
      { pageUrl: input.request.pageUrl, tabKey: input.request.tabKey },
      input.current
    )
  ) {
    return {
      typeCode: null,
      nextStatus: "expired",
      auditSummary: "code submit rejected: page changed",
      isError: true,
      message: STALE_CODE_MESSAGE,
    }
  }

  return {
    typeCode: code,
    nextStatus: null,
    auditSummary: null,
    isError: false,
    message: "",
  }
}

export function planAfterType(
  result: "typed" | "page-mismatch" | "no-field" | "failed"
): SubmitPlan {
  if (result === "typed") {
    return {
      typeCode: null,
      nextStatus: "resolved",
      auditSummary: CODE_SUBMITTED_AUDIT,
      isError: false,
      message: "Code submitted on the same page.",
    }
  }
  if (result === "page-mismatch") {
    return {
      typeCode: null,
      nextStatus: "expired",
      auditSummary: "code submit rejected: page changed",
      isError: true,
      message: STALE_CODE_MESSAGE,
    }
  }
  return {
    typeCode: null,
    nextStatus: null,
    auditSummary: "code submit failed",
    isError: true,
    message:
      "The code was not typed. Do not retry or resend. Call request_human if the page changed.",
  }
}

export function scrubCode(text: string, code: string): string | null {
  if (code && text.includes(code)) return null
  return text
}

export function decideStatus(input: {
  request: HelpRequest | null
  current: PageLocation | null
}):
  | { ok: false; message: string }
  | {
      ok: true
      requestId: string
      status: HelpStatus
      nextStatus: HelpStatus | null
    } {
  if (!input.request) {
    return {
      ok: false,
      message: "Unknown help request. Call request_human again.",
    }
  }
  if (
    input.request.status === "pending" &&
    input.current &&
    !samePage(
      { pageUrl: input.request.pageUrl, tabKey: input.request.tabKey },
      input.current
    )
  ) {
    return {
      ok: true,
      requestId: input.request.id,
      status: "expired",
      nextStatus: "expired",
    }
  }
  return {
    ok: true,
    requestId: input.request.id,
    status: input.request.status,
    nextStatus: null,
  }
}
