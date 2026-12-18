import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { and, asc, count, desc, eq, gt, gte, inArray, ne } from "drizzle-orm"

import { env as publicEnv } from "@/env"
import { mcpEndpoint } from "@/lib/mcp-path"
import {
  PAID_PLANS_LIVE,
  SETTINGS_BILLING_ENABLED,
} from "@/lib/settings-billing"
import { db } from "@/server/db"
import { toolContext } from "@/server/lib/run-context"
import { endRuns } from "@/server/lib/replay"
import { stopAllWorkers } from "@/server/lib/workers"
import {
  desktop,
  desktopAuditLog,
  desktopSnapshot,
  member,
  organization,
  user,
} from "@/server/db/schema"
import { decideTeammateDesktopAccess } from "@/server/lib/desktop-access"
import { emitDesktopEvent } from "@/server/lib/desktop-events"
import {
  boundReason,
  declinedHelpAudit,
  formatHeldDuration,
  resolvedHelpAudit,
} from "@/server/lib/human-help"
import {
  listHelpRequests,
  noticesForDesktop,
  resolvePendingHelp,
  settleHelpRow,
} from "@/server/lib/human-help-db"
import {
  activityTouchesDesktop,
  admitRunningDesktop,
  desktopIsIdle,
  parseMemAvailableMib,
  reconcileDesktopStatus,
  shouldStopDuringReconcile,
} from "@/server/lib/desktop-lifecycle"
import { env } from "@/server/env"
import {
  configuredDesktopTemplateId,
  DesktopRuntimeError,
  getDesktopRuntime,
} from "@/server/lib/desktop-runtime"
import type { ObservedSandbox } from "@/server/lib/desktop-runtime"
import { toBrowserVncUrl } from "@/server/lib/desktop-vnc/url"
import {
  isStripeConfigured,
  resolveOrgEntitlement,
  resolveUserEntitlements,
} from "@/server/lib/entitlements"
import { notifyUser } from "@/server/lib/notify"

import type {
  AuditLogDto,
  DesktopOwnerDto,
  DesktopRecordDto,
  DesktopResponse,
  DesktopStatus,
  SnapshotDto,
  TeamDesktopsResponse,
  TeamMemberDesktopDto,
  ViewerRole,
} from "./model"

type DesktopRow = typeof desktop.$inferSelect
type AuditRow = typeof desktopAuditLog.$inferSelect
type SnapshotRow = typeof desktopSnapshot.$inferSelect

function normalizeStatus(value: string): DesktopStatus {
  if (value === "pausing") return "paused"
  if (
    value === "stopped" ||
    value === "starting" ||
    value === "running" ||
    value === "paused" ||
    value === "error"
  ) {
    return value
  }
  return "stopped"
}

function normalizeSnapshotMode(value: string): "full" | "filesystem" {
  return value === "filesystem" ? "filesystem" : "full"
}

function parseRole(roleValue: string | null | undefined): ViewerRole {
  if (!roleValue) return "member"
  const roles = roleValue.split(",").map((part) => part.trim())
  if (roles.includes("owner")) return "owner"
  if (roles.includes("admin")) return "admin"
  return "member"
}

function toDto(
  row: DesktopRow,
  takeoverByName: string | null = null,
  options?: { viewOnly?: boolean }
): DesktopRecordDto {
  return {
    id: row.id,
    sandboxId: row.sandboxId,
    templateId: row.templateId,
    status: normalizeStatus(row.status),
    vncUrl: toBrowserVncUrl({
      storedUrl: row.vncUrl,
      desktopId: row.id,
      origin: new URL(publicEnv.NEXT_PUBLIC_APP_URL).origin,
      viewOnly: Boolean(options?.viewOnly),
      proxy: env.DESKTOP_RUNTIME === "e2b",
    }),
    takeoverActive: row.takeoverActive,
    takeoverByUserId: row.takeoverByUserId,
    takeoverByName,
    sharedWithOrg: row.sharedWithOrg,
    lastActiveAt: row.lastActiveAt ? row.lastActiveAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function toAuditDto(row: AuditRow): AuditLogDto {
  return {
    id: row.id,
    actor: row.actor,
    tool: row.tool,
    summary: row.summary,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  }
}

function toSnapshotDto(row: SnapshotRow): SnapshotDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    mode: normalizeSnapshotMode(row.mode),
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  }
}

function mcpEndpointUrl(): string {
  return mcpEndpoint(publicEnv.NEXT_PUBLIC_APP_URL)
}

async function resolveTakeoverByName(
  userId: string | null
): Promise<string | null> {
  if (!userId) return null
  const [row] = await db
    .select({ name: user.name, email: user.email })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1)
  return row?.name || row?.email || null
}

async function getDesktopOwner(userId: string): Promise<DesktopOwnerDto> {
  const [row] = await db
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1)
  if (!row) {
    return { id: userId, name: "user", email: "" }
  }
  return row
}

export async function listRecentAuditLogs(
  desktopId: string,
  retentionDays = 7,
  options?: { after?: Date; limit?: number }
): Promise<AuditLogDto[]> {
  const cutoff = new Date(Date.now() - retentionDays * 86_400_000)
  const limit = options?.limit ?? 50

  if (options?.after) {
    const rows = await db
      .select()
      .from(desktopAuditLog)
      .where(
        and(
          eq(desktopAuditLog.desktopId, desktopId),
          gte(desktopAuditLog.createdAt, cutoff),
          gt(desktopAuditLog.createdAt, options.after)
        )
      )
      .orderBy(asc(desktopAuditLog.createdAt))
      .limit(limit)
    return rows.map(toAuditDto)
  }

  const rows = await db
    .select()
    .from(desktopAuditLog)
    .where(
      and(
        eq(desktopAuditLog.desktopId, desktopId),
        gte(desktopAuditLog.createdAt, cutoff)
      )
    )
    .orderBy(desc(desktopAuditLog.createdAt))
    .limit(limit)
  return rows.map(toAuditDto)
}

export async function listSnapshotsForDesktop(
  desktopId: string
): Promise<SnapshotDto[]> {
  const rows = await db
    .select()
    .from(desktopSnapshot)
    .where(eq(desktopSnapshot.desktopId, desktopId))
    .orderBy(desc(desktopSnapshot.createdAt))
  return rows.map(toSnapshotDto)
}

export async function recordAuditEvent(input: {
  desktopId: string
  userId: string
  actor: "agent" | "human" | "system"
  tool: string
  summary: string
  status?: "ok" | "blocked" | "error"
}): Promise<AuditLogDto> {
  const ctx = toolContext()
  const onWorker = ctx?.target?.workerId
  const summary =
    onWorker && input.actor === "agent"
      ? `[worker ${onWorker.slice(0, 8)}] ${input.summary}`
      : input.summary
  if (ctx && input.actor === "agent")
    ctx.audit = { summary: input.summary, status: input.status ?? "ok" }
  const [inserted] = await db
    .insert(desktopAuditLog)
    .values({
      id: randomUUID(),
      desktopId: input.desktopId,
      userId: input.userId,
      actor: input.actor,
      tool: input.tool,
      summary,
      status: input.status ?? "ok",
    })
    .returning()

  const entry = toAuditDto(inserted)
  emitDesktopEvent({
    type: "audit",
    desktopId: input.desktopId,
    entry,
  })
  if (activityTouchesDesktop(input.actor)) {
    await db
      .update(desktop)
      .set({ lastActiveAt: new Date() })
      .where(eq(desktop.id, input.desktopId))
  }
  return entry
}

async function pendingHelpFor(desktopId: string) {
  return noticesForDesktop(desktopId)
}

async function noteHelpResolved(
  desktopId: string,
  userId: string
): Promise<void> {
  const resolved = await resolvePendingHelp(desktopId)
  for (const request of resolved) {
    await recordAuditEvent({
      desktopId,
      userId,
      actor: "human",
      tool: "human.help.resolved",
      summary: resolvedHelpAudit(
        request.kind,
        request.pageUrl,
        formatHeldDuration(Date.now() - request.createdAt.getTime())
      ),
    })
  }
}

async function emitDesktopState(row: DesktopRow): Promise<DesktopRecordDto> {
  const takeoverByName = await resolveTakeoverByName(row.takeoverByUserId)
  const dto = toDto(row, takeoverByName)
  emitDesktopEvent({
    type: "desktop",
    desktopId: row.id,
    desktop: dto,
  })
  return dto
}

async function syncSandboxStatus(current: DesktopRow): Promise<DesktopRow> {
  const runtime = getDesktopRuntime()
  if (!runtime.isConfigured()) return current

  let observed: ObservedSandbox | null = null
  if (current.sandboxId) {
    try {
      observed = await runtime.observe(current.sandboxId)
      if (shouldStopDuringReconcile(observed, runtime.kind)) {
        await runtime.pause(current.sandboxId)
        observed = await runtime.observe(current.sandboxId)
      }
    } catch {
      return current
    }
  }

  const next = reconcileDesktopStatus({
    dbStatus: current.status,
    hasSandboxId: Boolean(current.sandboxId),
    observed,
  })
  const nextVncUrl =
    next.clearVnc || !current.sandboxId
      ? null
      : (runtime.vncUrl(current.sandboxId) ?? current.vncUrl)

  if (next.status === current.status && nextVncUrl === current.vncUrl) {
    return current
  }

  const [synced] = await db
    .update(desktop)
    .set({
      status: next.status,
      vncUrl: nextVncUrl,
    })
    .where(eq(desktop.id, current.id))
    .returning()
  if (!synced) return current
  await emitDesktopState(synced)
  if (current.status === "running" && synced.status === "error") {
    void notifyUser(synced.userId, "desktop_stopped")
  }
  return synced
}

export async function pauseIdleDesktops(now = new Date()): Promise<number> {
  if (env.DESKTOP_IDLE_MS <= 0) return 0
  const rows = await db
    .select()
    .from(desktop)
    .where(eq(desktop.status, "running"))
  let paused = 0
  for (const row of rows) {
    if (!desktopIsIdle(row.lastActiveAt, now, env.DESKTOP_IDLE_MS)) continue
    const result = await pauseDesktop(row.userId, null, {
      actor: "system",
      tool: "desktop.idle_pause",
      summary: "paused desktop after idle",
    })
    if (result.ok) paused += 1
  }
  return paused
}

export async function reconcileDesktops(): Promise<{
  checked: number
  updated: number
}> {
  const rows = await db.select().from(desktop)
  let updated = 0
  for (const row of rows) {
    const before = row.status
    const synced = await syncSandboxStatus(row)
    if (synced.status !== before || synced.vncUrl !== row.vncUrl) updated += 1
  }
  return { checked: rows.length, updated }
}

async function buildOwnerDesktopResponse(
  row: DesktopRow | null,
  userId: string,
  activeOrganizationId?: string | null
): Promise<DesktopResponse> {
  const runtimeConfigured = getDesktopRuntime().isConfigured()
  const stripeConfigured = isStripeConfigured()
  const [entitlement, owner] = await Promise.all([
    resolveUserEntitlements(userId, activeOrganizationId),
    getDesktopOwner(userId),
  ])

  if (!row) {
    return {
      desktop: null,
      auditLogs: [],
      snapshots: [],
      entitlement,
      runtimeConfigured,
      stripeConfigured,
      mcpUrl: mcpEndpointUrl(),
      owner,
      viewerRole: "owner",
      readOnly: true,
      canTakeover: true,
      pendingHelp: [],
    }
  }

  const isOwnerHolding = Boolean(
    row.takeoverActive && row.takeoverByUserId === userId
  )
  const readOnly = !isOwnerHolding

  const [takeoverByName, auditLogs, snapshots, pendingHelp] = await Promise.all(
    [
      resolveTakeoverByName(row.takeoverByUserId),
      listRecentAuditLogs(row.id, entitlement.limits.auditRetentionDays),
      listSnapshotsForDesktop(row.id),
      pendingHelpFor(row.id),
    ]
  )

  return {
    desktop: toDto(row, takeoverByName, { viewOnly: readOnly }),
    auditLogs,
    snapshots,
    entitlement,
    runtimeConfigured,
    stripeConfigured,
    mcpUrl: mcpEndpointUrl(),
    owner,
    viewerRole: "owner",
    readOnly,
    canTakeover: true,
    pendingHelp,
  }
}

export async function getDesktopForUser(
  userId: string,
  activeOrganizationId?: string | null
): Promise<DesktopResponse> {
  const [existing] = await db
    .select()
    .from(desktop)
    .where(eq(desktop.userId, userId))
    .limit(1)

  if (!existing) {
    return buildOwnerDesktopResponse(null, userId, activeOrganizationId)
  }

  const current = await syncSandboxStatus(existing)
  return buildOwnerDesktopResponse(current, userId, activeOrganizationId)
}

export async function startOrResumeDesktop(
  userId: string,
  activeOrganizationId?: string | null
): Promise<
  | { ok: true; data: DesktopResponse }
  | {
      ok: false
      status: 502 | 503
      code: string
      message: string
    }
> {
  const runtime = getDesktopRuntime()
  if (!runtime.isConfigured()) {
    return { ok: false, ...runtime.notConfigured }
  }

  const entitlement = await resolveUserEntitlements(
    userId,
    activeOrganizationId
  )
  const timeoutSeconds = entitlement.limits.sandboxTimeoutSeconds

  let [row] = await db
    .select()
    .from(desktop)
    .where(eq(desktop.userId, userId))
    .limit(1)

  let alreadyRunning = false
  if (row?.sandboxId) {
    try {
      alreadyRunning = (await runtime.observe(row.sandboxId)) === "running"
    } catch {
      alreadyRunning = false
    }
  }

  if (!alreadyRunning) {
    const liveWhere = row
      ? and(
          inArray(desktop.status, ["running", "starting"]),
          ne(desktop.id, row.id)
        )
      : inArray(desktop.status, ["running", "starting"])
    const [counted] = await db
      .select({ n: count() })
      .from(desktop)
      .where(liveWhere)
    let memAvailableMib: number | null = null
    const headroomMib =
      runtime.kind === "microsandbox" ? env.DESKTOP_MEMORY_HEADROOM_MIB : 0
    if (headroomMib > 0) {
      try {
        memAvailableMib = parseMemAvailableMib(
          readFileSync("/proc/meminfo", "utf8")
        )
      } catch {
        memAvailableMib = null
      }
    }
    const admission = admitRunningDesktop({
      alreadyRunning: false,
      otherLive: Number(counted?.n ?? 0),
      cap: env.DESKTOP_MAX_RUNNING,
      memAvailableMib,
      vmMemoryMib: env.MICROSANDBOX_DESKTOP_MEMORY_MIB,
      headroomMib,
    })
    if (!admission.ok) {
      return {
        ok: false,
        status: 503,
        code: "DESKTOP_AT_CAPACITY",
        message: admission.message,
      }
    }
  }

  if (!row) {
    const [inserted] = await db
      .insert(desktop)
      .values({
        id: randomUUID(),
        userId,
        templateId: configuredDesktopTemplateId(),
        status: "starting",
      })
      .returning()
    row = inserted
  } else {
    const [marking] = await db
      .update(desktop)
      .set({ status: "starting" })
      .where(eq(desktop.id, row.id))
      .returning()
    if (marking) row = marking
  }

  try {
    let sandboxId = row.sandboxId
    let domain: string | undefined
    let actionLabel = "attached running desktop"

    if (sandboxId) {
      const live = await runtime.get(sandboxId)
      if (!live) {
        const created = await runtime.create({
          templateId: row.templateId,
          userId,
          timeoutSeconds,
        })
        sandboxId = created.sandboxId
        domain = created.domain
        actionLabel = `provisioned desktop (${sandboxId})`
      } else if (live.state === "paused") {
        const resumed = await runtime.resume(sandboxId, timeoutSeconds)
        sandboxId = resumed.sandboxId
        domain = resumed.domain
        actionLabel = `resumed desktop (${sandboxId})`
      }
    } else {
      const created = await runtime.create({
        templateId: row.templateId,
        userId,
        timeoutSeconds,
      })
      sandboxId = created.sandboxId
      domain = created.domain
      actionLabel = `provisioned desktop (${sandboxId})`
    }

    const vncUrl = runtime.vncUrl(sandboxId, domain) ?? row.vncUrl

    const [updated] = await db
      .update(desktop)
      .set({
        sandboxId,
        status: "running",
        vncUrl,
        lastActiveAt: new Date(),
      })
      .where(eq(desktop.id, row.id))
      .returning()

    await recordAuditEvent({
      desktopId: updated.id,
      userId,
      actor: "system",
      tool: "desktop.start",
      summary: actionLabel,
    })
    await emitDesktopState(updated)

    return {
      ok: true,
      data: await buildOwnerDesktopResponse(
        updated,
        userId,
        activeOrganizationId
      ),
    }
  } catch (error) {
    const [errored] = await db
      .update(desktop)
      .set({ status: "error" })
      .where(eq(desktop.id, row.id))
      .returning()

    const message =
      error instanceof Error
        ? error.message
        : "Failed to reach the desktop runtime"
    const code =
      error instanceof DesktopRuntimeError
        ? error.code
        : "DESKTOP_RUNTIME_UNAVAILABLE"

    await recordAuditEvent({
      desktopId: row.id,
      userId,
      actor: "system",
      tool: "desktop.start",
      summary: message,
      status: "error",
    })
    if (errored) {
      await emitDesktopState(errored)
    }

    return {
      ok: false,
      status: 502,
      code,
      message,
    }
  }
}

export async function pauseDesktop(
  userId: string,
  activeOrganizationId?: string | null,
  options?: { actor?: "human" | "system"; tool?: string; summary?: string }
): Promise<
  | { ok: true; data: DesktopResponse }
  | {
      ok: false
      status: 404 | 502 | 503
      code: string
      message: string
    }
> {
  const runtime = getDesktopRuntime()
  if (!runtime.isConfigured()) {
    return { ok: false, ...runtime.notConfigured }
  }

  const [row] = await db
    .select()
    .from(desktop)
    .where(eq(desktop.userId, userId))
    .limit(1)

  if (!row || !row.sandboxId) {
    return {
      ok: false,
      status: 404,
      code: "DESKTOP_NOT_FOUND",
      message: "No active desktop to pause.",
    }
  }

  await endRuns(row.id, null).catch(() => {})

  const [marked] = await db
    .update(desktop)
    .set({ status: "pausing", vncUrl: null })
    .where(eq(desktop.id, row.id))
    .returning()
  if (!marked) {
    return {
      ok: false,
      status: 404,
      code: "DESKTOP_NOT_FOUND",
      message: "No active desktop to pause.",
    }
  }
  await emitDesktopState(marked)

  try {
    await runtime.pause(row.sandboxId)

    const actor = options?.actor ?? "human"
    const [updated] = await db
      .update(desktop)
      .set({
        status: "paused",
        vncUrl: null,
        ...(actor === "human" ? { lastActiveAt: new Date() } : {}),
      })
      .where(eq(desktop.id, row.id))
      .returning()

    await recordAuditEvent({
      desktopId: updated.id,
      userId,
      actor,
      tool: options?.tool ?? "desktop.pause",
      summary: options?.summary ?? `paused desktop (${row.sandboxId})`,
    })
    await emitDesktopState(updated)

    return {
      ok: true,
      data: await buildOwnerDesktopResponse(
        updated,
        userId,
        activeOrganizationId
      ),
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to pause desktop"
    const code =
      error instanceof DesktopRuntimeError
        ? error.code
        : "DESKTOP_RUNTIME_UNAVAILABLE"

    try {
      const observed = await runtime.observe(row.sandboxId)
      if (
        observed === "stopped" ||
        observed === "crashed" ||
        observed === "paused" ||
        observed === "missing"
      ) {
        const [settled] = await db
          .update(desktop)
          .set({ status: "paused", vncUrl: null })
          .where(eq(desktop.id, row.id))
          .returning()
        if (settled) await emitDesktopState(settled)
      }
    } catch {
      // Leave `pausing` so the next reconcile can map a crashed stop to paused.
    }

    return {
      ok: false,
      status: 502,
      code,
      message,
    }
  }
}

export async function terminateDesktop(
  userId: string,
  activeOrganizationId?: string | null
): Promise<
  | { ok: true; data: DesktopResponse }
  | {
      ok: false
      status: 404 | 502 | 503
      code: string
      message: string
    }
> {
  const runtime = getDesktopRuntime()
  if (!runtime.isConfigured()) {
    return { ok: false, ...runtime.notConfigured }
  }

  const [row] = await db
    .select()
    .from(desktop)
    .where(eq(desktop.userId, userId))
    .limit(1)

  if (!row || !row.sandboxId) {
    return {
      ok: false,
      status: 404,
      code: "DESKTOP_NOT_FOUND",
      message: "No active desktop sandbox to terminate.",
    }
  }

  await stopAllWorkers(userId).catch(() => {})
  await endRuns(row.id).catch(() => {})

  const previousSandboxId = row.sandboxId

  try {
    await runtime.kill(previousSandboxId)

    const [updated] = await db
      .update(desktop)
      .set({
        sandboxId: null,
        vncUrl: null,
        status: "stopped",
        takeoverActive: false,
        takeoverByUserId: null,
        lastActiveAt: new Date(),
      })
      .where(eq(desktop.id, row.id))
      .returning()

    await recordAuditEvent({
      desktopId: updated.id,
      userId,
      actor: "human",
      tool: "desktop.terminate",
      summary: `terminated desktop (${previousSandboxId})`,
    })
    await emitDesktopState(updated)

    return {
      ok: true,
      data: await buildOwnerDesktopResponse(
        updated,
        userId,
        activeOrganizationId
      ),
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to terminate desktop"
    const code =
      error instanceof DesktopRuntimeError
        ? error.code
        : "DESKTOP_RUNTIME_UNAVAILABLE"

    return {
      ok: false,
      status: 502,
      code,
      message,
    }
  }
}

export async function setTakeoverState(
  userId: string,
  active: boolean,
  activeOrganizationId?: string | null
): Promise<DesktopResponse> {
  let [row] = await db
    .select()
    .from(desktop)
    .where(eq(desktop.userId, userId))
    .limit(1)

  if (!row) {
    const [inserted] = await db
      .insert(desktop)
      .values({
        id: randomUUID(),
        userId,
        templateId: configuredDesktopTemplateId(),
        status: "stopped",
        takeoverActive: active,
        takeoverByUserId: active ? userId : null,
      })
      .returning()
    row = inserted
  } else {
    const [updated] = await db
      .update(desktop)
      .set({
        takeoverActive: active,
        takeoverByUserId: active ? userId : null,
      })
      .where(eq(desktop.id, row.id))
      .returning()
    if (updated) row = updated
  }

  await recordAuditEvent({
    desktopId: row.id,
    userId,
    actor: "human",
    tool: active ? "human.takeover" : "human.release",
    summary: active
      ? "human took control — agent mutations paused"
      : "human released control — agent ready",
  })
  if (!active) await noteHelpResolved(row.id, userId)
  await emitDesktopState(row)

  return buildOwnerDesktopResponse(row, userId, activeOrganizationId)
}

export async function settleDesktopHelp(input: {
  actorUserId: string
  ownerUserId: string
  organizationId?: string | null
  requestId: string
  outcome: "done" | "declined"
  note?: string | null
}): Promise<
  | { ok: true; data: DesktopResponse }
  | {
      ok: false
      status: 400 | 402 | 403 | 404
      code: string
      message: string
    }
> {
  const ownerUserId = input.ownerUserId
  let row: DesktopRow | undefined
  if (input.actorUserId === ownerUserId) {
    const [existing] = await db
      .select()
      .from(desktop)
      .where(eq(desktop.userId, ownerUserId))
      .limit(1)
    row = existing
  } else {
    if (!input.organizationId) {
      return {
        ok: false,
        status: 400,
        code: "NO_ACTIVE_ORGANIZATION",
        message: "Select or create an organization first.",
      }
    }
    const view = await getTeamMemberDesktop(
      input.actorUserId,
      input.organizationId,
      ownerUserId
    )
    if (!view.ok) return view
    if (!view.data.canTakeover) {
      return {
        ok: false,
        status: 403,
        code: "FORBIDDEN",
        message: "You cannot resolve help on this desktop.",
      }
    }
    const [existing] = await db
      .select()
      .from(desktop)
      .where(eq(desktop.userId, ownerUserId))
      .limit(1)
    row = existing
  }

  if (!row) {
    return {
      ok: false,
      status: 404,
      code: "HELP_NOT_FOUND",
      message: "No desktop help request matches that id.",
    }
  }

  const requests = await listHelpRequests(row.id)
  const target = requests.find((item) => item.id === input.requestId)
  if (!target) {
    return {
      ok: false,
      status: 404,
      code: "HELP_NOT_FOUND",
      message: "No desktop help request matches that id.",
    }
  }

  if (target.status === "pending") {
    const note =
      input.outcome === "declined" ? boundReason(input.note ?? "") : null
    const settled = await settleHelpRow({
      id: target.id,
      desktopId: row.id,
      status: input.outcome === "done" ? "resolved" : "declined",
      note,
    })
    if (settled) {
      const held = formatHeldDuration(Date.now() - target.createdAt.getTime())
      await recordAuditEvent({
        desktopId: row.id,
        userId: input.actorUserId,
        actor: "human",
        tool:
          input.outcome === "done"
            ? "human.help.resolved"
            : "human.help.declined",
        summary:
          input.outcome === "done"
            ? resolvedHelpAudit(target.kind, target.pageUrl, held)
            : declinedHelpAudit(target.kind, target.pageUrl, held, note),
      })
    }
  }

  if (row.takeoverActive && row.takeoverByUserId === input.actorUserId) {
    const [released] = await db
      .update(desktop)
      .set({ takeoverActive: false, takeoverByUserId: null })
      .where(eq(desktop.id, row.id))
      .returning()
    if (released) row = released
    await recordAuditEvent({
      desktopId: row.id,
      userId: input.actorUserId,
      actor: "human",
      tool: "human.release",
      summary: "human released control — agent ready",
    })
    await emitDesktopState(row)
  }

  if (input.actorUserId === ownerUserId) {
    return {
      ok: true,
      data: await buildOwnerDesktopResponse(
        row,
        input.actorUserId,
        input.organizationId
      ),
    }
  }
  const again = await getTeamMemberDesktop(
    input.actorUserId,
    input.organizationId ?? "",
    ownerUserId
  )
  if (!again.ok) return again
  return { ok: true, data: again.data }
}

export async function setDesktopSharing(
  userId: string,
  sharedWithOrg: boolean,
  activeOrganizationId?: string | null
): Promise<DesktopResponse> {
  let [row] = await db
    .select()
    .from(desktop)
    .where(eq(desktop.userId, userId))
    .limit(1)

  if (!row) {
    const [inserted] = await db
      .insert(desktop)
      .values({
        id: randomUUID(),
        userId,
        templateId: configuredDesktopTemplateId(),
        status: "stopped",
        sharedWithOrg,
      })
      .returning()
    row = inserted
  } else {
    const [updated] = await db
      .update(desktop)
      .set({ sharedWithOrg })
      .where(eq(desktop.id, row.id))
      .returning()
    if (updated) row = updated
  }

  await recordAuditEvent({
    desktopId: row.id,
    userId,
    actor: "human",
    tool: "desktop.share",
    summary: sharedWithOrg
      ? "shared desktop view with organization"
      : "made desktop private to owner and admins",
  })
  await emitDesktopState(row)

  return buildOwnerDesktopResponse(row, userId, activeOrganizationId)
}

export async function createDesktopSnapshot(
  userId: string,
  input: {
    name: string
    description?: string
    mode?: "full" | "filesystem"
  },
  actor: "human" | "agent" = "human",
  activeOrganizationId?: string | null
): Promise<
  | { ok: true; data: DesktopResponse; snapshot: SnapshotDto }
  | {
      ok: false
      status: 402 | 409 | 502 | 503
      code: string
      message: string
    }
> {
  const runtime = getDesktopRuntime()
  if (!runtime.isConfigured()) {
    return { ok: false, ...runtime.notConfigured }
  }

  const [row] = await db
    .select()
    .from(desktop)
    .where(eq(desktop.userId, userId))
    .limit(1)

  if (!row || !row.sandboxId || row.status !== "running") {
    return {
      ok: false,
      status: 409,
      code: "DESKTOP_NOT_RUNNING",
      message: "Start your desktop before saving a checkpoint snapshot.",
    }
  }

  const entitlement = await resolveUserEntitlements(
    userId,
    activeOrganizationId
  )
  if (entitlement.usage.snapshotCount >= entitlement.limits.maxSnapshots) {
    return {
      ok: false,
      status: 402,
      code: "PLAN_LIMIT_REACHED",
      message: `Snapshot limit reached (${entitlement.usage.snapshotCount}/${entitlement.limits.maxSnapshots} on ${entitlement.planName}). ${SETTINGS_BILLING_ENABLED ? "Upgrade at /settings/billing or delete" : "Delete"} an older checkpoint.`,
    }
  }

  const cleanName = input.name.trim().slice(0, 80) || "checkpoint"
  const mode = input.mode === "filesystem" ? "filesystem" : "full"

  try {
    const created = await runtime.snapshot(row.sandboxId, {
      name: `scorci-${row.id.slice(0, 8)}-${Date.now()}`,
      mode,
    })

    const [inserted] = await db
      .insert(desktopSnapshot)
      .values({
        id: randomUUID(),
        desktopId: row.id,
        userId,
        name: cleanName,
        description: input.description?.trim() || null,
        e2bSnapshotId: created.snapshotId,
        sourceSandboxId: row.sandboxId,
        mode,
        status: "ready",
      })
      .returning()

    const snapshot = toSnapshotDto(inserted)

    await recordAuditEvent({
      desktopId: row.id,
      userId,
      actor,
      tool: "desktop.snapshot.create",
      summary: `saved ${mode} checkpoint "${cleanName}" (${created.snapshotId})`,
    })

    const snapshots = await listSnapshotsForDesktop(row.id)
    emitDesktopEvent({
      type: "snapshots",
      desktopId: row.id,
      snapshots,
    })

    return {
      ok: true,
      data: await buildOwnerDesktopResponse(row, userId, activeOrganizationId),
      snapshot,
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to create snapshot"
    const code =
      error instanceof DesktopRuntimeError
        ? error.code
        : "DESKTOP_SNAPSHOT_FAILED"

    await recordAuditEvent({
      desktopId: row.id,
      userId,
      actor,
      tool: "desktop.snapshot.create",
      summary: message,
      status: "error",
    })

    return {
      ok: false,
      status: 502,
      code,
      message,
    }
  }
}

export async function restoreDesktopSnapshot(
  userId: string,
  snapshotId: string,
  actor: "human" | "agent" = "human",
  activeOrganizationId?: string | null
): Promise<
  | { ok: true; data: DesktopResponse }
  | {
      ok: false
      status: 404 | 502 | 503
      code: string
      message: string
    }
> {
  const runtime = getDesktopRuntime()
  if (!runtime.isConfigured()) {
    return { ok: false, ...runtime.notConfigured }
  }

  const [snap] = await db
    .select()
    .from(desktopSnapshot)
    .where(
      and(
        eq(desktopSnapshot.id, snapshotId),
        eq(desktopSnapshot.userId, userId)
      )
    )
    .limit(1)

  if (!snap) {
    return {
      ok: false,
      status: 404,
      code: "SNAPSHOT_NOT_FOUND",
      message: "Checkpoint snapshot not found.",
    }
  }

  const [row] = await db
    .select()
    .from(desktop)
    .where(eq(desktop.id, snap.desktopId))
    .limit(1)

  if (!row) {
    return {
      ok: false,
      status: 404,
      code: "DESKTOP_NOT_FOUND",
      message: "Desktop not found for snapshot.",
    }
  }

  const entitlement = await resolveUserEntitlements(
    userId,
    activeOrganizationId
  )

  try {
    if (row.sandboxId) {
      await runtime.kill(row.sandboxId).catch(() => {})
    }

    const created = await runtime.create({
      templateId: snap.e2bSnapshotId,
      userId,
      timeoutSeconds: entitlement.limits.sandboxTimeoutSeconds,
    })

    const vncUrl =
      runtime.vncUrl(created.sandboxId, created.domain) ?? row.vncUrl

    const [updated] = await db
      .update(desktop)
      .set({
        sandboxId: created.sandboxId,
        status: "running",
        vncUrl,
        lastActiveAt: new Date(),
      })
      .where(eq(desktop.id, row.id))
      .returning()

    await recordAuditEvent({
      desktopId: updated.id,
      userId,
      actor,
      tool: "desktop.snapshot.restore",
      summary: `restored checkpoint "${snap.name}" -> ${created.sandboxId}`,
    })
    await emitDesktopState(updated)

    return {
      ok: true,
      data: await buildOwnerDesktopResponse(
        updated,
        userId,
        activeOrganizationId
      ),
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to restore snapshot"
    const code =
      error instanceof DesktopRuntimeError
        ? error.code
        : "DESKTOP_RESTORE_FAILED"

    await recordAuditEvent({
      desktopId: row.id,
      userId,
      actor,
      tool: "desktop.snapshot.restore",
      summary: message,
      status: "error",
    })

    return {
      ok: false,
      status: 502,
      code,
      message,
    }
  }
}

export async function deleteDesktopSnapshot(
  userId: string,
  snapshotId: string
): Promise<
  | { ok: true; deletedId: string; snapshots: SnapshotDto[] }
  | { ok: false; status: 404; code: string; message: string }
> {
  const [snap] = await db
    .select()
    .from(desktopSnapshot)
    .where(
      and(
        eq(desktopSnapshot.id, snapshotId),
        eq(desktopSnapshot.userId, userId)
      )
    )
    .limit(1)

  if (!snap) {
    return {
      ok: false,
      status: 404,
      code: "SNAPSHOT_NOT_FOUND",
      message: "Checkpoint snapshot not found.",
    }
  }

  const runtime = getDesktopRuntime()
  if (runtime.isConfigured()) {
    await runtime.deleteSnapshot(snap.e2bSnapshotId).catch(() => false)
  }

  await db.delete(desktopSnapshot).where(eq(desktopSnapshot.id, snap.id))

  await recordAuditEvent({
    desktopId: snap.desktopId,
    userId,
    actor: "human",
    tool: "desktop.snapshot.delete",
    summary: `deleted checkpoint "${snap.name}"`,
  })

  const snapshots = await listSnapshotsForDesktop(snap.desktopId)
  emitDesktopEvent({
    type: "snapshots",
    desktopId: snap.desktopId,
    snapshots,
  })

  return {
    ok: true,
    deletedId: snap.id,
    snapshots,
  }
}

export async function listTeamDesktops(
  viewerUserId: string,
  organizationId: string
): Promise<
  | { ok: true; data: TeamDesktopsResponse }
  | { ok: false; status: 403 | 404; code: string; message: string }
> {
  const [org] = await db
    .select({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
    })
    .from(organization)
    .where(eq(organization.id, organizationId))
    .limit(1)

  if (!org) {
    return {
      ok: false,
      status: 404,
      code: "ORGANIZATION_NOT_FOUND",
      message: "Organization not found.",
    }
  }

  const [viewerMembership] = await db
    .select({ role: member.role })
    .from(member)
    .where(
      and(
        eq(member.organizationId, organizationId),
        eq(member.userId, viewerUserId)
      )
    )
    .limit(1)

  if (!viewerMembership) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "You are not a member of this organization.",
    }
  }

  const viewerRole = parseRole(viewerMembership.role)

  const [rows, orgEntitlement] = await Promise.all([
    db
      .select({
        userId: member.userId,
        role: member.role,
        name: user.name,
        email: user.email,
        image: user.image,
        desktopId: desktop.id,
        status: desktop.status,
        takeoverActive: desktop.takeoverActive,
        takeoverByUserId: desktop.takeoverByUserId,
        sharedWithOrg: desktop.sharedWithOrg,
        lastActiveAt: desktop.lastActiveAt,
      })
      .from(member)
      .innerJoin(user, eq(member.userId, user.id))
      .leftJoin(desktop, eq(desktop.userId, member.userId))
      .where(eq(member.organizationId, organizationId))
      .orderBy(asc(member.createdAt)),
    resolveOrgEntitlement(organizationId),
  ])

  const takeoverUserIds = [
    ...new Set(
      rows
        .map((r) => r.takeoverByUserId)
        .filter((id): id is string => Boolean(id))
    ),
  ]

  const takeoverUsers =
    takeoverUserIds.length > 0
      ? await db
          .select({ id: user.id, name: user.name, email: user.email })
          .from(user)
          .where(inArray(user.id, takeoverUserIds))
      : []

  const takeoverNameMap = new Map(
    takeoverUsers.map((u) => [u.id, u.name || u.email])
  )

  const members: TeamMemberDesktopDto[] = rows.map((row) => {
    const sharedWithOrg = row.sharedWithOrg ?? true
    const canView = decideTeammateDesktopAccess({
      viewerUserId,
      ownerUserId: row.userId,
      sharedWithOrg,
    }).ok

    return {
      userId: row.userId,
      name: row.name,
      email: row.email,
      image: row.image,
      role: row.role,
      desktopId: row.desktopId,
      status: normalizeStatus(row.status ?? "stopped"),
      takeoverActive: row.takeoverActive ?? false,
      takeoverByUserId: row.takeoverByUserId ?? null,
      takeoverByName: row.takeoverByUserId
        ? (takeoverNameMap.get(row.takeoverByUserId) ?? null)
        : null,
      sharedWithOrg,
      canView,
      lastActiveAt: row.lastActiveAt ? row.lastActiveAt.toISOString() : null,
    }
  })

  return {
    ok: true,
    data: {
      organization: org,
      viewerRole,
      orgEntitlement,
      members,
    },
  }
}

export async function getTeamMemberDesktop(
  viewerUserId: string,
  organizationId: string,
  targetUserId: string
): Promise<
  | { ok: true; data: DesktopResponse }
  | { ok: false; status: 403 | 404; code: string; message: string }
> {
  if (viewerUserId === targetUserId) {
    return {
      ok: true,
      data: await getDesktopForUser(viewerUserId, organizationId),
    }
  }

  const [viewerMembership, targetMembership] = await Promise.all([
    db
      .select({ role: member.role })
      .from(member)
      .where(
        and(
          eq(member.organizationId, organizationId),
          eq(member.userId, viewerUserId)
        )
      )
      .limit(1),
    db
      .select({ role: member.role })
      .from(member)
      .where(
        and(
          eq(member.organizationId, organizationId),
          eq(member.userId, targetUserId)
        )
      )
      .limit(1),
  ])

  if (!viewerMembership[0]) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "You are not a member of this organization.",
    }
  }

  if (!targetMembership[0]) {
    return {
      ok: false,
      status: 404,
      code: "MEMBER_NOT_FOUND",
      message: "Team member not found in this organization.",
    }
  }

  const viewerRole = parseRole(viewerMembership[0].role)
  const viewerIsAdmin = viewerRole === "owner" || viewerRole === "admin"

  const [existing] = await db
    .select()
    .from(desktop)
    .where(eq(desktop.userId, targetUserId))
    .limit(1)

  if (
    existing &&
    !decideTeammateDesktopAccess({
      viewerUserId,
      ownerUserId: targetUserId,
      sharedWithOrg: existing.sharedWithOrg,
    }).ok
  ) {
    return {
      ok: false,
      status: 403,
      code: "DESKTOP_PRIVATE",
      message: "This teammate has disabled organization viewing.",
    }
  }

  const [orgEntitlement, entitlement, owner] = await Promise.all([
    resolveOrgEntitlement(organizationId),
    resolveUserEntitlements(targetUserId, organizationId),
    getDesktopOwner(targetUserId),
  ])

  const canTakeover = viewerIsAdmin && orgEntitlement.sharedTakeoverEnabled

  if (!existing) {
    return {
      ok: true,
      data: {
        desktop: null,
        auditLogs: [],
        snapshots: [],
        entitlement,
        runtimeConfigured: getDesktopRuntime().isConfigured(),
        stripeConfigured: isStripeConfigured(),
        mcpUrl: "",
        owner,
        viewerRole,
        readOnly: true,
        canTakeover,
        pendingHelp: [],
      },
    }
  }

  const current = await syncSandboxStatus(existing)
  const isViewerHolding = Boolean(
    current.takeoverActive && current.takeoverByUserId === viewerUserId
  )
  const readOnly = !isViewerHolding

  const [takeoverByName, auditLogs, snapshots, pendingHelp] = await Promise.all(
    [
      resolveTakeoverByName(current.takeoverByUserId),
      listRecentAuditLogs(current.id, entitlement.limits.auditRetentionDays),
      listSnapshotsForDesktop(current.id),
      pendingHelpFor(current.id),
    ]
  )

  return {
    ok: true,
    data: {
      desktop: toDto(current, takeoverByName, { viewOnly: readOnly }),
      auditLogs,
      snapshots,
      entitlement,
      runtimeConfigured: getDesktopRuntime().isConfigured(),
      stripeConfigured: isStripeConfigured(),
      mcpUrl: "",
      owner,
      viewerRole,
      readOnly,
      canTakeover,
      pendingHelp,
    },
  }
}

export async function setTeamMemberTakeover(
  viewerUserId: string,
  organizationId: string,
  targetUserId: string,
  active: boolean
): Promise<
  | { ok: true; data: DesktopResponse }
  | { ok: false; status: 402 | 403 | 404; code: string; message: string }
> {
  if (viewerUserId === targetUserId) {
    return {
      ok: true,
      data: await setTakeoverState(viewerUserId, active, organizationId),
    }
  }

  const [viewerMembership, targetMembership, orgEntitlement, viewerInfo] =
    await Promise.all([
      db
        .select({ role: member.role })
        .from(member)
        .where(
          and(
            eq(member.organizationId, organizationId),
            eq(member.userId, viewerUserId)
          )
        )
        .limit(1),
      db
        .select({ role: member.role })
        .from(member)
        .where(
          and(
            eq(member.organizationId, organizationId),
            eq(member.userId, targetUserId)
          )
        )
        .limit(1),
      resolveOrgEntitlement(organizationId),
      getDesktopOwner(viewerUserId),
    ])

  if (!viewerMembership[0]) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "You are not a member of this organization.",
    }
  }

  const viewerRole = parseRole(viewerMembership[0].role)
  if (viewerRole !== "owner" && viewerRole !== "admin") {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message:
        "Only organization owners or admins can take over team desktops.",
    }
  }

  if (!targetMembership[0]) {
    return {
      ok: false,
      status: 404,
      code: "MEMBER_NOT_FOUND",
      message: "Team member not found in this organization.",
    }
  }

  if (!orgEntitlement.sharedTakeoverEnabled) {
    return {
      ok: false,
      status: 402,
      code: "TEAM_PLAN_REQUIRED",
      message: PAID_PLANS_LIVE
        ? "Shared team VNC takeover handoff requires the Team plan. Upgrade at /organization/billing."
        : "Shared team takeover handoff comes with the Team plan, coming soon. The desktop owner can take over now.",
    }
  }

  let [row] = await db
    .select()
    .from(desktop)
    .where(eq(desktop.userId, targetUserId))
    .limit(1)

  if (
    row &&
    !decideTeammateDesktopAccess({
      viewerUserId,
      ownerUserId: targetUserId,
      sharedWithOrg: row.sharedWithOrg,
    }).ok
  ) {
    return {
      ok: false,
      status: 403,
      code: "DESKTOP_PRIVATE",
      message: "This teammate's desktop is private.",
    }
  }

  if (!row) {
    const [inserted] = await db
      .insert(desktop)
      .values({
        id: randomUUID(),
        userId: targetUserId,
        templateId: configuredDesktopTemplateId(),
        status: "stopped",
        takeoverActive: active,
        takeoverByUserId: active ? viewerUserId : null,
      })
      .returning()
    row = inserted
  } else {
    const [updated] = await db
      .update(desktop)
      .set({
        takeoverActive: active,
        takeoverByUserId: active ? viewerUserId : null,
      })
      .where(eq(desktop.id, row.id))
      .returning()
    if (updated) row = updated
  }

  const actorLabel = viewerInfo.name || viewerInfo.email || "admin"
  await recordAuditEvent({
    desktopId: row.id,
    userId: targetUserId,
    actor: "human",
    tool: active ? "human.takeover" : "human.release",
    summary: active
      ? `${actorLabel} took control — agent mutations paused`
      : `${actorLabel} released control — agent ready`,
  })
  if (!active) await noteHelpResolved(row.id, targetUserId)
  await emitDesktopState(row)

  return getTeamMemberDesktop(viewerUserId, organizationId, targetUserId)
}

export async function authorizeDesktopStream(
  viewerUserId: string,
  activeOrganizationId: string | null,
  requestedDesktopId?: string
): Promise<
  | {
      ok: true
      desktopId: string | null
      ownerUserId: string
      readOnly: boolean
    }
  | { ok: false; status: 403 | 404; code: string; message: string }
> {
  if (!requestedDesktopId) {
    const [own] = await db
      .select({
        id: desktop.id,
        takeoverActive: desktop.takeoverActive,
        takeoverByUserId: desktop.takeoverByUserId,
      })
      .from(desktop)
      .where(eq(desktop.userId, viewerUserId))
      .limit(1)
    const isOwnerHolding = Boolean(
      own?.takeoverActive && own.takeoverByUserId === viewerUserId
    )
    return {
      ok: true,
      desktopId: own?.id ?? null,
      ownerUserId: viewerUserId,
      readOnly: !isOwnerHolding,
    }
  }

  const [row] = await db
    .select()
    .from(desktop)
    .where(eq(desktop.id, requestedDesktopId))
    .limit(1)

  if (!row) {
    return {
      ok: false,
      status: 404,
      code: "DESKTOP_NOT_FOUND",
      message: "Desktop not found.",
    }
  }

  if (row.userId === viewerUserId) {
    const isOwnerHolding = Boolean(
      row.takeoverActive && row.takeoverByUserId === viewerUserId
    )
    return {
      ok: true,
      desktopId: row.id,
      ownerUserId: viewerUserId,
      readOnly: !isOwnerHolding,
    }
  }

  if (!activeOrganizationId) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "Select an organization to stream team desktops.",
    }
  }

  const [viewerMembership, ownerMembership] = await Promise.all([
    db
      .select({ role: member.role })
      .from(member)
      .where(
        and(
          eq(member.organizationId, activeOrganizationId),
          eq(member.userId, viewerUserId)
        )
      )
      .limit(1),
    db
      .select({ role: member.role })
      .from(member)
      .where(
        and(
          eq(member.organizationId, activeOrganizationId),
          eq(member.userId, row.userId)
        )
      )
      .limit(1),
  ])

  if (!viewerMembership[0] || !ownerMembership[0]) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "Access denied for this desktop stream.",
    }
  }

  if (
    !decideTeammateDesktopAccess({
      viewerUserId,
      ownerUserId: row.userId,
      sharedWithOrg: row.sharedWithOrg,
    }).ok
  ) {
    return {
      ok: false,
      status: 403,
      code: "DESKTOP_PRIVATE",
      message: "This teammate's desktop is private.",
    }
  }

  const isViewerHolding = Boolean(
    row.takeoverActive && row.takeoverByUserId === viewerUserId
  )

  return {
    ok: true,
    desktopId: row.id,
    ownerUserId: row.userId,
    readOnly: !isViewerHolding,
  }
}

export async function getStreamSyncPayload(
  desktopId: string,
  ownerUserId: string,
  activeOrganizationId: string | null,
  readOnly: boolean
): Promise<{
  desktop: DesktopRecordDto | null
  auditLogs: AuditLogDto[]
  snapshots: SnapshotDto[]
  pendingHelp: DesktopResponse["pendingHelp"]
}> {
  const [row] = await db
    .select()
    .from(desktop)
    .where(eq(desktop.id, desktopId))
    .limit(1)

  if (!row) {
    return { desktop: null, auditLogs: [], snapshots: [], pendingHelp: [] }
  }

  const entitlement = await resolveUserEntitlements(
    ownerUserId,
    activeOrganizationId
  )
  const [takeoverByName, auditLogs, snapshots, pendingHelp] = await Promise.all(
    [
      resolveTakeoverByName(row.takeoverByUserId),
      listRecentAuditLogs(row.id, entitlement.limits.auditRetentionDays),
      listSnapshotsForDesktop(row.id),
      pendingHelpFor(row.id),
    ]
  )

  return {
    desktop: toDto(row, takeoverByName, { viewOnly: readOnly }),
    auditLogs,
    snapshots,
    pendingHelp,
  }
}
