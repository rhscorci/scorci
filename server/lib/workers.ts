import "server-only"

import { randomUUID } from "node:crypto"
import { and, desc, eq, inArray, lt, or } from "drizzle-orm"

import { db } from "@/server/db"
import { desktop, desktopSnapshot, desktopWorker } from "@/server/db/schema"
import { emitDesktopEvent } from "@/server/lib/desktop-events"
import { getDesktopRuntime } from "@/server/lib/desktop-runtime"
import { resolveUserEntitlements } from "@/server/lib/entitlements"
import { endRuns } from "@/server/lib/replay"

/*
 * Fork & parallel. A worker is a second (third, ...) desktop started from a checkpoint of the main one: the same
 * files, sign-ins and open apps at that moment. Agents drive a worker by passing its id as `worker` to any desktop
 * tool. Workers stop on their own after WORKER_IDLE_MS without a call or WORKER_MAX_MS in total.
 */

const WORKER_IDLE_MS = 20 * 60_000
const WORKER_MAX_MS = 60 * 60_000
const LIVE = ["starting", "running"]

export type WorkerDto = {
  id: string
  label: string
  task: string | null
  status: string
  vncUrl: string | null
  fromSnapshotId: string | null
  error: string | null
  createdAt: string
  lastActiveAt: string
  endedAt: string | null
}

type Row = typeof desktopWorker.$inferSelect

export class WorkerError extends Error {
  constructor(
    readonly code:
      | "no_desktop"
      | "desktop_not_running"
      | "plan_limit"
      | "checkpoint_not_found"
      | "not_found"
      | "fork_failed"
      | "runtime_missing",
    message: string
  ) {
    super(message)
  }
}

function toDto(row: Row): WorkerDto {
  return {
    id: row.id,
    label: row.label,
    task: row.task,
    status: row.status,
    vncUrl: LIVE.includes(row.status) ? row.vncUrl : null,
    fromSnapshotId: row.fromSnapshotId,
    error: row.error,
    createdAt: row.createdAt.toISOString(),
    lastActiveAt: row.lastActiveAt.toISOString(),
    endedAt: row.endedAt?.toISOString() ?? null,
  }
}

export async function listWorkers(
  desktopId: string,
  includeEnded = true
): Promise<WorkerDto[]> {
  const rows = await db
    .select()
    .from(desktopWorker)
    .where(
      includeEnded
        ? eq(desktopWorker.desktopId, desktopId)
        : and(
            eq(desktopWorker.desktopId, desktopId),
            inArray(desktopWorker.status, LIVE)
          )
    )
    .orderBy(desc(desktopWorker.createdAt))
    .limit(includeEnded ? 20 : 10)
  return rows.map(toDto)
}

async function broadcast(desktopId: string) {
  emitDesktopEvent({
    type: "workers",
    desktopId,
    workers: await listWorkers(desktopId),
  })
}

async function mainDesktop(userId: string) {
  const [row] = await db
    .select()
    .from(desktop)
    .where(eq(desktop.userId, userId))
    .limit(1)
  return row ?? null
}

/** Find a live worker of this user by full id, id prefix (8+ chars) or label. */
export async function findLiveWorker(
  userId: string,
  ref: string
): Promise<Row | null> {
  const key = ref.trim()
  if (!key) return null
  const rows = await db
    .select()
    .from(desktopWorker)
    .where(
      and(eq(desktopWorker.userId, userId), inArray(desktopWorker.status, LIVE))
    )
  return (
    rows.find((r) => r.id === key) ??
    (key.length >= 6 ? rows.find((r) => r.id.startsWith(key)) : undefined) ??
    rows.find((r) => r.label.toLowerCase() === key.toLowerCase()) ??
    null
  )
}

export async function touchWorker(id: string) {
  await db
    .update(desktopWorker)
    .set({ lastActiveAt: new Date() })
    .where(eq(desktopWorker.id, id))
}

export async function forkWorker(
  userId: string,
  input: { label?: string; task?: string; checkpointId?: string }
): Promise<WorkerDto> {
  const runtime = getDesktopRuntime()
  if (!runtime.isConfigured())
    throw new WorkerError("runtime_missing", runtime.notConfigured.message)
  const main = await mainDesktop(userId)
  if (!main)
    throw new WorkerError(
      "no_desktop",
      "Start the main desktop once before forking it."
    )

  const ent = await resolveUserEntitlements(userId)
  const live = await db
    .select({ id: desktopWorker.id })
    .from(desktopWorker)
    .where(
      and(eq(desktopWorker.userId, userId), inArray(desktopWorker.status, LIVE))
    )
  if (live.length >= ent.limits.maxWorkers) {
    throw new WorkerError(
      "plan_limit",
      ent.limits.maxWorkers === 0
        ? `Parallel desktops are part of Personal and Team (${ent.planName} runs one desktop). Holding the token unlocks Personal.`
        : `${live.length}/${ent.limits.maxWorkers} workers already running on ${ent.planName}. Stop one with desktop_worker_stop first.`
    )
  }

  let templateId: string
  let tempTemplateId: string | null = null
  let fromSnapshotId: string | null = null
  if (input.checkpointId) {
    const [snap] = await db
      .select()
      .from(desktopSnapshot)
      .where(
        and(
          eq(desktopSnapshot.userId, userId),
          or(
            eq(desktopSnapshot.id, input.checkpointId),
            eq(desktopSnapshot.name, input.checkpointId)
          )
        )
      )
      .limit(1)
    if (!snap)
      throw new WorkerError(
        "checkpoint_not_found",
        `No checkpoint "${input.checkpointId}". List them with desktop_snapshot action=list.`
      )
    templateId = snap.e2bSnapshotId
    fromSnapshotId = snap.id
  } else {
    if (main.status !== "running" || !main.sandboxId) {
      throw new WorkerError(
        "desktop_not_running",
        "The main desktop is not running. Start it, or fork from a saved checkpoint instead."
      )
    }
    try {
      const snap = await runtime.snapshot(main.sandboxId, {
        name: `scorci-fork-${main.id.slice(0, 8)}-${Date.now()}`,
        mode: "full",
      })
      templateId = snap.snapshotId
      tempTemplateId = snap.snapshotId
    } catch (error) {
      throw new WorkerError(
        "fork_failed",
        `Could not copy the desktop: ${error instanceof Error ? error.message : "unknown error"}`
      )
    }
  }

  const label = (input.label?.trim() || `worker ${live.length + 1}`).slice(
    0,
    40
  )
  const [row] = await db
    .insert(desktopWorker)
    .values({
      id: randomUUID(),
      userId,
      desktopId: main.id,
      label,
      task: input.task?.trim().slice(0, 500) || null,
      status: "starting",
      fromSnapshotId,
      tempTemplateId,
    })
    .returning()
  await broadcast(main.id)

  try {
    const created = await runtime.create({
      templateId,
      userId,
      timeoutSeconds: ent.limits.sandboxTimeoutSeconds,
    })
    const [updated] = await db
      .update(desktopWorker)
      .set({
        status: "running",
        sandboxId: created.sandboxId,
        vncUrl: runtime.vncUrl(created.sandboxId, created.domain, {
          viewOnly: true,
        }),
        lastActiveAt: new Date(),
      })
      .where(eq(desktopWorker.id, row.id))
      .returning()
    await broadcast(main.id)
    return toDto(updated)
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error"
    await db
      .update(desktopWorker)
      .set({ status: "error", error: message, endedAt: new Date() })
      .where(eq(desktopWorker.id, row.id))
    if (tempTemplateId)
      await runtime.deleteSnapshot(tempTemplateId).catch(() => false)
    await broadcast(main.id)
    throw new WorkerError("fork_failed", `Worker did not start: ${message}`)
  }
}

async function shutDown(row: Row, reason: string | null) {
  const runtime = getDesktopRuntime()
  if (row.sandboxId) await runtime.kill(row.sandboxId).catch(() => {})
  if (row.tempTemplateId)
    await runtime.deleteSnapshot(row.tempTemplateId).catch(() => false)
  const [updated] = await db
    .update(desktopWorker)
    .set({ status: "stopped", endedAt: new Date(), error: reason })
    .where(eq(desktopWorker.id, row.id))
    .returning()
  await endRuns(row.desktopId, row.id)
  await broadcast(row.desktopId)
  return toDto(updated)
}

export async function stopWorker(
  userId: string,
  ref: string
): Promise<WorkerDto> {
  const row = await findLiveWorker(userId, ref)
  if (!row) throw new WorkerError("not_found", `No running worker "${ref}".`)
  return shutDown(row, null)
}

export async function stopAllWorkers(userId: string) {
  const rows = await db
    .select()
    .from(desktopWorker)
    .where(
      and(eq(desktopWorker.userId, userId), inArray(desktopWorker.status, LIVE))
    )
  for (const row of rows) await shutDown(row, "stopped with the main desktop")
}

/** Maintenance: stop workers that sat idle or ran past their time. */
export async function reapWorkers(): Promise<number> {
  const now = Date.now()
  const rows = await db
    .select()
    .from(desktopWorker)
    .where(
      and(
        inArray(desktopWorker.status, LIVE),
        or(
          lt(desktopWorker.lastActiveAt, new Date(now - WORKER_IDLE_MS)),
          lt(desktopWorker.createdAt, new Date(now - WORKER_MAX_MS))
        )
      )
    )
  for (const row of rows) {
    const idle = now - row.lastActiveAt.getTime() >= WORKER_IDLE_MS
    await shutDown(
      row,
      idle
        ? "stopped after 20 minutes without a call"
        : "stopped after its 60-minute limit"
    )
  }
  return rows.length
}
