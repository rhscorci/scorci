import "server-only"

import { randomUUID } from "node:crypto"
import { and, asc, desc, eq, isNull, or } from "drizzle-orm"

import { db } from "@/server/db"
import { steerMessage } from "@/server/db/schema"
import { emitDesktopEvent } from "@/server/lib/desktop-events"

/*
 * Steer live: the person watching types a note, the agent gets it appended to its very next tool result and can
 * answer with steer_reply. Notes addressed to the main desktop (workerId null) reach the agent working there; notes
 * for a worker reach calls made with that worker id.
 */

export const STEER_MAX_CHARS = 600

export type SteerMessageDto = {
  id: string
  workerId: string | null
  text: string
  createdAt: string
  deliveredAt: string | null
  reply: string | null
  repliedAt: string | null
}

type Row = typeof steerMessage.$inferSelect

function toDto(row: Row): SteerMessageDto {
  return {
    id: row.id,
    workerId: row.workerId,
    text: row.text,
    createdAt: row.createdAt.toISOString(),
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
    reply: row.reply,
    repliedAt: row.repliedAt?.toISOString() ?? null,
  }
}

export async function listSteer(
  desktopId: string,
  limit = 30
): Promise<SteerMessageDto[]> {
  const rows = await db
    .select()
    .from(steerMessage)
    .where(eq(steerMessage.desktopId, desktopId))
    .orderBy(desc(steerMessage.createdAt))
    .limit(limit)
  return rows.reverse().map(toDto)
}

async function broadcast(desktopId: string) {
  emitDesktopEvent({
    type: "steer",
    desktopId,
    messages: await listSteer(desktopId),
  })
}

export async function sendSteer(input: {
  desktopId: string
  authorUserId: string
  text: string
  workerId?: string | null
}): Promise<SteerMessageDto> {
  const text = input.text.trim().slice(0, STEER_MAX_CHARS)
  const [row] = await db
    .insert(steerMessage)
    .values({
      id: randomUUID(),
      desktopId: input.desktopId,
      workerId: input.workerId ?? null,
      authorUserId: input.authorUserId,
      text,
    })
    .returning()
  await broadcast(input.desktopId)
  return toDto(row)
}

/** Take the notes waiting for this target, mark them delivered, and return the text block to append. */
export async function takeSteerFor(
  desktopId: string,
  workerId: string | null
): Promise<string | null> {
  const pending = await db
    .select()
    .from(steerMessage)
    .where(
      and(
        eq(steerMessage.desktopId, desktopId),
        isNull(steerMessage.deliveredAt),
        workerId
          ? eq(steerMessage.workerId, workerId)
          : isNull(steerMessage.workerId)
      )
    )
    .orderBy(asc(steerMessage.createdAt))
    .limit(10)
  if (!pending.length) return null
  const now = new Date()
  for (const row of pending) {
    await db
      .update(steerMessage)
      .set({ deliveredAt: now })
      .where(eq(steerMessage.id, row.id))
  }
  await broadcast(desktopId)
  const lines = pending.map((row) => {
    const ago = Math.max(
      0,
      Math.round((now.getTime() - row.createdAt.getTime()) / 1000)
    )
    return `- [${row.id.slice(0, 8)}] (${ago}s ago) ${row.text}`
  })
  return [
    "",
    "── Message from the person watching this desktop ──",
    ...lines,
    "Follow these instructions before your next step; they override your current plan where they conflict.",
    "Acknowledge with steer_reply (pass the id in brackets) so they see you got it.",
  ].join("\n")
}

/** The agent's answer to one note (or to the latest delivered one when no id is given). */
export async function replySteer(
  desktopId: string,
  idPrefix: string | undefined,
  reply: string
) {
  const delivered = await db
    .select()
    .from(steerMessage)
    .where(
      and(
        eq(steerMessage.desktopId, desktopId),
        or(isNull(steerMessage.reply), eq(steerMessage.reply, ""))
      )
    )
    .orderBy(desc(steerMessage.createdAt))
    .limit(20)
  const target = idPrefix
    ? delivered.find((row) => row.id.startsWith(idPrefix.trim()))
    : delivered.find((row) => row.deliveredAt)
  if (!target) return null
  const [row] = await db
    .update(steerMessage)
    .set({
      reply: reply.trim().slice(0, STEER_MAX_CHARS),
      repliedAt: new Date(),
    })
    .where(eq(steerMessage.id, target.id))
    .returning()
  await broadcast(desktopId)
  return toDto(row)
}
