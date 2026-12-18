import "server-only"

import { randomUUID } from "node:crypto"
import { lookup } from "node:dns/promises"
import { and, desc, eq } from "drizzle-orm"

import { env as publicEnv } from "@/env"
import { db } from "@/server/db"
import { notificationChannel } from "@/server/db/schema"
import { env } from "@/server/env"
import {
  type ChannelKind,
  type ChannelTarget,
  type NotifyEvent,
  type NotifyPayload,
  NOTIFY_EVENTS,
  buildRequest,
  checkTarget,
  dedupeKey,
  dedupeWindowMs,
  isNotifyEvent,
  isPrivateHost,
} from "@/server/lib/notify-format"
import { deriveBoxKey, open, seal } from "@/server/lib/secret-box"

export const MAX_CHANNELS = 5
const SEND_TIMEOUT_MS = 6_000

function boxKey() {
  return deriveBoxKey(env.BETTER_AUTH_SECRET, "notification-channel")
}

export type ChannelDto = {
  id: string
  kind: ChannelKind
  label: string
  display: string
  events: NotifyEvent[]
  enabled: boolean
  lastStatus: string | null
  lastError: string | null
  lastSentAt: string | null
  createdAt: string
}

type Row = typeof notificationChannel.$inferSelect

function parseEvents(raw: string): NotifyEvent[] {
  return raw.split(",").filter(isNotifyEvent)
}

function toDto(row: Row): ChannelDto {
  return {
    id: row.id,
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- only checked kinds are ever inserted
    kind: row.kind as ChannelKind,
    label: row.label,
    display: row.display,
    events: parseEvents(row.events),
    enabled: row.enabled,
    lastStatus: row.lastStatus,
    lastError: row.lastError,
    lastSentAt: row.lastSentAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }
}

export async function listChannels(userId: string): Promise<ChannelDto[]> {
  const rows = await db
    .select()
    .from(notificationChannel)
    .where(eq(notificationChannel.userId, userId))
    .orderBy(desc(notificationChannel.createdAt))
  return rows.map(toDto)
}

export type ChannelResult =
  | { ok: true; channel: ChannelDto }
  | { ok: false; status: 400 | 404 | 409; message: string }

export async function createChannel(
  userId: string,
  input: {
    kind: ChannelKind
    label?: string
    url?: string
    botToken?: string
    chatId?: string
    signingSecret?: string
    events?: string[]
  }
): Promise<ChannelResult> {
  const existing = await listChannels(userId)
  if (existing.length >= MAX_CHANNELS) {
    return {
      ok: false,
      status: 409,
      message: `You can keep up to ${MAX_CHANNELS} alert channels.`,
    }
  }
  const checked = checkTarget(input)
  if (!checked.ok) return { ok: false, status: 400, message: checked.message }
  const events = (input.events ?? [...NOTIFY_EVENTS]).filter(isNotifyEvent)
  if (events.length === 0) {
    return { ok: false, status: 400, message: "Pick at least one alert." }
  }
  const label =
    (input.label ?? "").trim().slice(0, 40) || defaultLabel(input.kind)
  const [row] = await db
    .insert(notificationChannel)
    .values({
      id: randomUUID(),
      userId,
      kind: input.kind,
      label,
      display: checked.display,
      sealedTarget: seal(boxKey(), JSON.stringify(checked.target)),
      events: events.join(","),
    })
    .returning()
  if (!row)
    return { ok: false, status: 400, message: "Could not save the channel." }
  return { ok: true, channel: toDto(row) }
}

function defaultLabel(kind: ChannelKind): string {
  return {
    telegram: "Telegram",
    slack: "Slack",
    discord: "Discord",
    webhook: "Webhook",
  }[kind]
}

export async function updateChannel(
  userId: string,
  id: string,
  patch: { enabled?: boolean; events?: string[]; label?: string }
): Promise<ChannelResult> {
  const set: Partial<typeof notificationChannel.$inferInsert> = {}
  if (patch.enabled !== undefined) set.enabled = patch.enabled
  if (patch.label !== undefined)
    set.label = patch.label.trim().slice(0, 40) || "Alerts"
  if (patch.events !== undefined) {
    const events = patch.events.filter(isNotifyEvent)
    if (events.length === 0)
      return { ok: false, status: 400, message: "Pick at least one alert." }
    set.events = events.join(",")
  }
  const [row] = await db
    .update(notificationChannel)
    .set(set)
    .where(
      and(
        eq(notificationChannel.id, id),
        eq(notificationChannel.userId, userId)
      )
    )
    .returning()
  if (!row) return { ok: false, status: 404, message: "Channel not found." }
  return { ok: true, channel: toDto(row) }
}

export async function deleteChannel(
  userId: string,
  id: string
): Promise<boolean> {
  const rows = await db
    .delete(notificationChannel)
    .where(
      and(
        eq(notificationChannel.id, id),
        eq(notificationChannel.userId, userId)
      )
    )
    .returning({ id: notificationChannel.id })
  return rows.length > 0
}

/** Resolve the host and refuse private addresses, so a webhook cannot reach our network. */
async function assertPublicDestination(url: string): Promise<void> {
  const { hostname } = new URL(url)
  if (isPrivateHost(hostname)) throw new Error("destination is not public")
  const addresses = await lookup(hostname, { all: true })
  if (
    addresses.length === 0 ||
    addresses.some((a) => isPrivateHost(a.address))
  ) {
    throw new Error("destination is not public")
  }
}

async function deliver(
  target: ChannelTarget,
  payload: NotifyPayload
): Promise<void> {
  const req = buildRequest(target, payload)
  if (target.kind === "webhook") await assertPublicDestination(req.url)
  const res = await fetch(req.url, {
    method: "POST",
    headers: req.headers,
    body: req.body,
    redirect: "error",
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  })
  if (!res.ok) {
    // Never echo the response body: it can contain the bot token or URL.
    throw new Error(`HTTP ${res.status}`)
  }
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : "failed"
  if (/^HTTP \d{3}$/.test(message)) return message
  if (/timeout|aborted/i.test(message)) return "timed out"
  if (/not public/.test(message)) return "address is not public"
  if (/ENOTFOUND|EAI_AGAIN/.test(message)) return "host not found"
  return "could not connect"
}

async function sendToRow(
  row: Row,
  payload: NotifyPayload
): Promise<{ ok: boolean; error: string | null }> {
  let error: string | null = null
  try {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- sealed by createChannel from a checked target
    const target = JSON.parse(open(boxKey(), row.sealedTarget)) as ChannelTarget
    await deliver(target, payload)
  } catch (caught) {
    error = safeError(caught)
  }
  await db
    .update(notificationChannel)
    .set({
      lastStatus: error ? "failed" : "sent",
      lastError: error,
      lastSentAt: new Date(),
    })
    .where(eq(notificationChannel.id, row.id))
  return { ok: !error, error }
}

const recent = new Map<string, number>()
const MAX_WINDOW_MS = 24 * 60 * 60 * 1000

function desktopLink(requestId?: string): string {
  const url = new URL("/desktop", publicEnv.NEXT_PUBLIC_APP_URL)
  if (requestId) url.searchParams.set("help", requestId)
  return url.toString()
}

/**
 * Fan an event out to every enabled channel that wants it. Never throws and
 * never blocks the caller for long: callers fire and forget.
 */
export async function notifyUser(
  userId: string,
  event: NotifyEvent,
  details: { helpKind?: string; siteHost?: string; requestId?: string } = {}
): Promise<number> {
  try {
    const rows = await db
      .select()
      .from(notificationChannel)
      .where(
        and(
          eq(notificationChannel.userId, userId),
          eq(notificationChannel.enabled, true)
        )
      )
    const payload: NotifyPayload = {
      event,
      ...details,
      at: new Date().toISOString(),
      link: desktopLink(details.requestId),
    }
    const now = Date.now()
    for (const [key, at] of recent)
      if (now - at > MAX_WINDOW_MS) recent.delete(key)
    const due = rows.filter((row) => {
      if (!parseEvents(row.events).includes(event)) return false
      const key = dedupeKey(row.id, payload)
      const last = recent.get(key)
      if (last !== undefined && now - last < dedupeWindowMs(event)) return false
      recent.set(key, now)
      return true
    })
    const results = await Promise.all(due.map((row) => sendToRow(row, payload)))
    return results.filter((r) => r.ok).length
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown"
    console.error(`[notify] ${event} failed: ${message}`)
    return 0
  }
}

export async function sendTestAlert(
  userId: string,
  id: string
): Promise<
  | { ok: true; channel: ChannelDto }
  | { ok: false; status: 404 | 502; message: string }
> {
  const [row] = await db
    .select()
    .from(notificationChannel)
    .where(
      and(
        eq(notificationChannel.id, id),
        eq(notificationChannel.userId, userId)
      )
    )
    .limit(1)
  if (!row) return { ok: false, status: 404, message: "Channel not found." }
  const result = await sendToRow(row, {
    event: "test",
    at: new Date().toISOString(),
    link: desktopLink(),
  })
  if (!result.ok)
    return {
      ok: false,
      status: 502,
      message: `Test alert failed: ${result.error}.`,
    }
  const [fresh] = await db
    .select()
    .from(notificationChannel)
    .where(eq(notificationChannel.id, id))
    .limit(1)
  return { ok: true, channel: toDto(fresh ?? row) }
}
