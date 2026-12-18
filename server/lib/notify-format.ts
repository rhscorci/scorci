import { createHmac } from "node:crypto"

/*
 * Pure part of alerts: which channels exist, how a target is validated, and
 * what each message says. No database, no network, so it is fully testable.
 *
 * Messages carry only the kind of event, the site's host and a link back to
 * /desktop on our own origin. Never codes, page text or screenshots.
 */

export const CHANNEL_KINDS = [
  "telegram",
  "slack",
  "discord",
  "webhook",
] as const
export type ChannelKind = (typeof CHANNEL_KINDS)[number]

export const NOTIFY_EVENTS = [
  "help_requested",
  "desktop_stopped",
  "quota_reached",
] as const
export type NotifyEvent = (typeof NOTIFY_EVENTS)[number]

export const EVENT_LABELS: Record<NotifyEvent, string> = {
  help_requested: "Your agent needs you (login, code, captcha)",
  desktop_stopped: "Desktop stopped unexpectedly",
  quota_reached: "Daily tool-call limit reached",
}

export function isChannelKind(value: string): value is ChannelKind {
  return (CHANNEL_KINDS as readonly string[]).includes(value)
}
export function isNotifyEvent(value: string): value is NotifyEvent {
  return (NOTIFY_EVENTS as readonly string[]).includes(value)
}

export type ChannelTarget =
  | { kind: "telegram"; botToken: string; chatId: string }
  | { kind: "slack"; url: string }
  | { kind: "discord"; url: string }
  | { kind: "webhook"; url: string; signingSecret: string }

export type TargetCheck =
  | { ok: true; target: ChannelTarget; display: string }
  | { ok: false; message: string }

function httpsUrl(raw: string): URL | null {
  try {
    const url = new URL(raw.trim())
    return url.protocol === "https:" ? url : null
  } catch {
    return null
  }
}

/** Hostnames that must never receive a webhook (SSRF guard, literal check). */
export function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "")
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".internal") ||
    host.endsWith(".local") ||
    host === "metadata.google.internal"
  ) {
    return true
  }
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])]
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    )
  }
  if (host.includes(":")) {
    return (
      host === "::1" ||
      host === "::" ||
      host.startsWith("fc") ||
      host.startsWith("fd") ||
      host.startsWith("fe80") ||
      host.startsWith("::ffff:")
    )
  }
  return false
}

export function checkTarget(input: {
  kind: ChannelKind
  url?: string
  botToken?: string
  chatId?: string
  signingSecret?: string
}): TargetCheck {
  switch (input.kind) {
    case "telegram": {
      const botToken = (input.botToken ?? "").trim()
      const chatId = (input.chatId ?? "").trim()
      if (!/^\d{5,16}:[A-Za-z0-9_-]{30,60}$/.test(botToken)) {
        return {
          ok: false,
          message:
            "That bot token does not look right. Copy it from @BotFather.",
        }
      }
      if (!/^-?\d{3,20}$/.test(chatId)) {
        return {
          ok: false,
          message:
            "Chat ID is a number, for example 123456789 or -1001234567890.",
        }
      }
      return {
        ok: true,
        target: { kind: "telegram", botToken, chatId },
        display: `Chat …${chatId.slice(-4)}`,
      }
    }
    case "slack": {
      const url = httpsUrl(input.url ?? "")
      if (
        !url ||
        url.hostname !== "hooks.slack.com" ||
        !url.pathname.startsWith("/services/")
      ) {
        return {
          ok: false,
          message:
            "Use a Slack incoming webhook URL (https://hooks.slack.com/services/…).",
        }
      }
      return {
        ok: true,
        target: { kind: "slack", url: url.toString() },
        display: "hooks.slack.com",
      }
    }
    case "discord": {
      const url = httpsUrl(input.url ?? "")
      const okHost =
        url &&
        [
          "discord.com",
          "discordapp.com",
          "ptb.discord.com",
          "canary.discord.com",
        ].includes(url.hostname)
      if (!url || !okHost || !url.pathname.startsWith("/api/webhooks/")) {
        return {
          ok: false,
          message:
            "Use a Discord webhook URL (https://discord.com/api/webhooks/…).",
        }
      }
      return {
        ok: true,
        target: { kind: "discord", url: url.toString() },
        display: "discord.com",
      }
    }
    case "webhook": {
      const url = httpsUrl(input.url ?? "")
      if (!url)
        return { ok: false, message: "Webhook URL must start with https://." }
      if (url.username || url.password) {
        return {
          ok: false,
          message: "Remove the username and password from the URL.",
        }
      }
      if (isPrivateHost(url.hostname)) {
        return {
          ok: false,
          message: "Webhooks must point to a public address.",
        }
      }
      const signingSecret = (input.signingSecret ?? "").trim()
      if (signingSecret.length < 16) {
        return {
          ok: false,
          message: "Signing secret needs at least 16 characters.",
        }
      }
      return {
        ok: true,
        target: { kind: "webhook", url: url.toString(), signingSecret },
        display: url.hostname,
      }
    }
  }
}

export type NotifyPayload = {
  event: NotifyEvent | "test"
  /** Help kind such as "2fa" or "captcha", when the event is help_requested. */
  helpKind?: string
  /** Host of the page the agent is on, never the full URL. */
  siteHost?: string
  requestId?: string
  at: string
  link: string
}

const HELP_WORDS: Record<string, string> = {
  captcha: "a captcha",
  "2fa": "a sign-in code",
  passkey: "a passkey",
  push: "a push approval",
  sso: "a single sign-on step",
  login: "a login",
}

export function headline(payload: NotifyPayload): string {
  switch (payload.event) {
    case "help_requested": {
      const what = HELP_WORDS[payload.helpKind ?? ""] ?? "you"
      const where = payload.siteHost ? ` on ${payload.siteHost}` : ""
      return `Scorci needs you: ${what}${where}`
    }
    case "desktop_stopped":
      return "Scorci: your desktop stopped unexpectedly"
    case "quota_reached":
      return "Scorci: today's tool-call limit is used up"
    case "test":
      return "Scorci test alert: this channel works"
  }
}

export function detail(payload: NotifyPayload): string {
  switch (payload.event) {
    case "help_requested":
      return "Open your desktop to take over. Codes are only entered there, never in a reply."
    case "desktop_stopped":
      return "Your files are kept. Open your desktop to start it again."
    case "quota_reached":
      return "Your agent's calls are paused until midnight UTC. Your desktop and files stay as they are."
    case "test":
      return "You will get alerts here when your agent needs you."
  }
}

export type OutgoingRequest = {
  url: string
  headers: Record<string, string>
  body: string
}

export function buildRequest(
  target: ChannelTarget,
  payload: NotifyPayload,
  nowSeconds = Math.floor(Date.now() / 1000)
): OutgoingRequest {
  const title = headline(payload)
  const text = detail(payload)
  const json = { "content-type": "application/json" }
  switch (target.kind) {
    case "telegram":
      return {
        url: `https://api.telegram.org/bot${target.botToken}/sendMessage`,
        headers: json,
        body: JSON.stringify({
          chat_id: target.chatId,
          text: `${title}\n${text}`,
          disable_web_page_preview: true,
          reply_markup: {
            inline_keyboard: [[{ text: "Open desktop", url: payload.link }]],
          },
        }),
      }
    case "slack":
      return {
        url: target.url,
        headers: json,
        body: JSON.stringify({
          text: `*${title}*\n${text}\n<${payload.link}|Open desktop>`,
        }),
      }
    case "discord":
      return {
        url: target.url,
        headers: json,
        body: JSON.stringify({
          content: `**${title}**\n${text}\n${payload.link}`,
          allowed_mentions: { parse: [] },
        }),
      }
    case "webhook": {
      const body = JSON.stringify({ ...payload, title, text })
      const signature = signWebhook(target.signingSecret, nowSeconds, body)
      return {
        url: target.url,
        headers: {
          ...json,
          "user-agent": "Scorci-Webhook/1",
          "x-scorci-event": payload.event,
          "x-scorci-timestamp": String(nowSeconds),
          "x-scorci-signature": `sha256=${signature}`,
        },
        body,
      }
    }
  }
}

/** HMAC over "<timestamp>.<body>", the same scheme Stripe-style receivers verify. */
export function signWebhook(
  secret: string,
  timestamp: number,
  body: string
): string {
  return createHmac("sha256", secret)
    .update(`${timestamp}.${body}`)
    .digest("hex")
}

/** The same alert for the same thing is sent at most once per window. */
export function dedupeKey(channelId: string, payload: NotifyPayload): string {
  return [
    channelId,
    payload.event,
    payload.requestId ?? payload.helpKind ?? "",
  ].join(":")
}

export const DEDUPE_WINDOW_MS = 10 * 60 * 1000

/** Quota alerts once a day; everything else at most once per 10 minutes. */
export function dedupeWindowMs(event: NotifyPayload["event"]): number {
  return event === "quota_reached" ? 24 * 60 * 60 * 1000 : DEDUPE_WINDOW_MS
}
