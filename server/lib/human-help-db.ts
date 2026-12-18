import { randomUUID } from "node:crypto"
import { and, desc, eq } from "drizzle-orm"

import { db } from "@/server/db"
import { desktop, desktopAuditLog, humanHelpRequest } from "@/server/db/schema"
import { emitDesktopEvent } from "@/server/lib/desktop-events"
import { configuredDesktopTemplateId } from "@/server/lib/desktop-runtime"
import { notifyUser } from "@/server/lib/notify"
import {
  type HelpKind,
  type HelpRequest,
  type HelpStatus,
  isHelpKind,
  planHelpRequest,
  publicHelpNotices,
  siteHost,
} from "@/server/lib/human-help"

type DesktopHandle = {
  id: string
  sandboxId: string | null
  status: string
}

function parseStatus(value: string): HelpStatus | null {
  if (
    value === "pending" ||
    value === "resolved" ||
    value === "expired" ||
    value === "declined"
  ) {
    return value
  }
  return null
}

function toRequest(
  row: typeof humanHelpRequest.$inferSelect
): HelpRequest | null {
  const status = parseStatus(row.status)
  if (!status || !isHelpKind(row.kind)) return null
  return {
    id: row.id,
    desktopId: row.desktopId,
    userId: row.userId,
    kind: row.kind,
    reason: row.reason,
    pageUrl: row.pageUrl,
    tabKey: row.tabKey,
    status,
    resolutionNote: row.resolutionNote,
    createdAt: row.createdAt,
  }
}

export async function ensureDesktopRow(userId: string): Promise<DesktopHandle> {
  const [existing] = await db
    .select()
    .from(desktop)
    .where(eq(desktop.userId, userId))
    .limit(1)
  if (existing) {
    return {
      id: existing.id,
      sandboxId: existing.sandboxId,
      status: existing.status,
    }
  }

  const [inserted] = await db
    .insert(desktop)
    .values({
      id: randomUUID(),
      userId,
      templateId: configuredDesktopTemplateId(),
      status: "stopped",
    })
    .onConflictDoNothing({ target: desktop.userId })
    .returning()
  if (inserted) {
    return {
      id: inserted.id,
      sandboxId: inserted.sandboxId,
      status: inserted.status,
    }
  }

  const [again] = await db
    .select()
    .from(desktop)
    .where(eq(desktop.userId, userId))
    .limit(1)
  if (!again) {
    throw new Error("Desktop row missing after insert")
  }
  return {
    id: again.id,
    sandboxId: again.sandboxId,
    status: again.status,
  }
}

export async function listHelpRequests(
  desktopId: string,
  status?: HelpStatus
): Promise<HelpRequest[]> {
  const rows = await db
    .select()
    .from(humanHelpRequest)
    .where(
      status
        ? and(
            eq(humanHelpRequest.desktopId, desktopId),
            eq(humanHelpRequest.status, status)
          )
        : eq(humanHelpRequest.desktopId, desktopId)
    )
  return rows.flatMap((row) => {
    const parsed = toRequest(row)
    return parsed ? [parsed] : []
  })
}

export async function countPendingHelp(desktopId: string): Promise<number> {
  const pending = await listHelpRequests(desktopId, "pending")
  return pending.length
}

async function recentHelpAudits(desktopId: string) {
  return db
    .select({
      tool: desktopAuditLog.tool,
      summary: desktopAuditLog.summary,
      createdAt: desktopAuditLog.createdAt,
    })
    .from(desktopAuditLog)
    .where(eq(desktopAuditLog.desktopId, desktopId))
    .orderBy(desc(desktopAuditLog.createdAt))
    .limit(40)
}

async function publishPendingHelp(desktopId: string): Promise<void> {
  const pending = await listHelpRequests(desktopId, "pending")
  const audits = await recentHelpAudits(desktopId)
  emitDesktopEvent({
    type: "help",
    desktopId,
    pending: publicHelpNotices(pending, audits),
  })
}

export async function noticesForDesktop(desktopId: string) {
  const pending = await listHelpRequests(desktopId, "pending")
  const audits = await recentHelpAudits(desktopId)
  return publicHelpNotices(pending, audits)
}

export async function settleHelpRow(input: {
  id: string
  desktopId: string
  status: "resolved" | "declined"
  note: string | null
}): Promise<HelpRequest | null> {
  const [row] = await db
    .update(humanHelpRequest)
    .set({ status: input.status, resolutionNote: input.note })
    .where(
      and(
        eq(humanHelpRequest.id, input.id),
        eq(humanHelpRequest.desktopId, input.desktopId),
        eq(humanHelpRequest.status, "pending")
      )
    )
    .returning()
  if (!row) return null
  await publishPendingHelp(row.desktopId)
  return toRequest(row)
}

export async function saveHelpRequest(input: {
  userId: string
  kind: HelpKind
  reason: string | null
  pageUrl: string
  tabKey: string
  now?: Date
}): Promise<{
  request: HelpRequest
  created: boolean
  auditSummary: string | null
  desktopId: string
}> {
  const row = await ensureDesktopRow(input.userId)
  const pending = await listHelpRequests(row.id, "pending")
  const planned = planHelpRequest({
    desktopId: row.id,
    userId: input.userId,
    kind: input.kind,
    reason: input.reason,
    pageUrl: input.pageUrl,
    tabKey: input.tabKey,
    pending,
    now: input.now ?? new Date(),
    newId: randomUUID(),
  })
  if (planned.created) {
    await db.insert(humanHelpRequest).values({
      id: planned.request.id,
      desktopId: planned.request.desktopId,
      userId: planned.request.userId,
      kind: planned.request.kind,
      reason: planned.request.reason,
      pageUrl: planned.request.pageUrl,
      tabKey: planned.request.tabKey,
      status: planned.request.status,
      createdAt: planned.request.createdAt,
    })
    void notifyUser(input.userId, "help_requested", {
      helpKind: planned.request.kind,
      siteHost: input.pageUrl ? siteHost(input.pageUrl) : undefined,
      requestId: planned.request.id,
    })
  }
  await publishPendingHelp(row.id)
  return {
    request: planned.request,
    created: planned.created,
    auditSummary: planned.auditSummary,
    desktopId: row.id,
  }
}

export async function loadHelpContext(
  userId: string,
  requestId: string
): Promise<{
  desktop: DesktopHandle | null
  request: HelpRequest | null
  pending: HelpRequest[]
}> {
  const [existing] = await db
    .select()
    .from(desktop)
    .where(eq(desktop.userId, userId))
    .limit(1)
  if (!existing) {
    return { desktop: null, request: null, pending: [] }
  }
  const pending = await listHelpRequests(existing.id, "pending")
  const [row] = await db
    .select()
    .from(humanHelpRequest)
    .where(
      and(
        eq(humanHelpRequest.id, requestId),
        eq(humanHelpRequest.desktopId, existing.id)
      )
    )
    .limit(1)
  return {
    desktop: {
      id: existing.id,
      sandboxId: existing.sandboxId,
      status: existing.status,
    },
    request: row ? toRequest(row) : null,
    pending,
  }
}

export async function setHelpStatus(
  id: string,
  status: HelpStatus
): Promise<void> {
  const [row] = await db
    .update(humanHelpRequest)
    .set({ status })
    .where(eq(humanHelpRequest.id, id))
    .returning({ desktopId: humanHelpRequest.desktopId })
  if (row) await publishPendingHelp(row.desktopId)
}

export async function resolvePendingHelp(
  desktopId: string
): Promise<HelpRequest[]> {
  const pending = await listHelpRequests(desktopId, "pending")
  if (pending.length === 0) return []
  await db
    .update(humanHelpRequest)
    .set({ status: "resolved" })
    .where(
      and(
        eq(humanHelpRequest.desktopId, desktopId),
        eq(humanHelpRequest.status, "pending")
      )
    )
  await publishPendingHelp(desktopId)
  return pending
}
