import { eq } from "drizzle-orm"
import { Elysia, t } from "elysia"

import { db } from "@/server/db"
import { desktop } from "@/server/db/schema"
import { requireAuth } from "@/server/lib/require-auth"
import {
  forkWorker,
  listWorkers,
  stopWorker,
  WorkerError,
} from "@/server/lib/workers"
import { recordAuditEvent } from "@/server/routes/desktop/service"

const Worker = t.Object({
  id: t.String(),
  label: t.String(),
  task: t.Nullable(t.String()),
  status: t.String(),
  vncUrl: t.Nullable(t.String()),
  fromSnapshotId: t.Nullable(t.String()),
  error: t.Nullable(t.String()),
  createdAt: t.String(),
  lastActiveAt: t.String(),
  endedAt: t.Nullable(t.String()),
})
const ErrorResponse = t.Object({ code: t.String(), message: t.String() })
const CODE_STATUS = {
  no_desktop: 409,
  desktop_not_running: 409,
  plan_limit: 402,
  checkpoint_not_found: 404,
  not_found: 404,
  fork_failed: 502,
  runtime_missing: 503,
} as const

async function ownDesktopId(userId: string) {
  const [row] = await db
    .select({ id: desktop.id })
    .from(desktop)
    .where(eq(desktop.userId, userId))
    .limit(1)
  return row?.id ?? null
}

/* Fork & parallel from the dashboard: list, fork, stop. */
export const workerRoutes = new Elysia({ prefix: "/workers" })
  .use(requireAuth)
  .get(
    "/",
    { auth: true, response: { 200: t.Array(Worker), 401: ErrorResponse } },
    async ({ user }) => {
      const id = await ownDesktopId(user.id)
      return id ? listWorkers(id) : []
    }
  )
  .post(
    "/",
    {
      auth: true,
      body: t.Object({
        label: t.Optional(t.String({ maxLength: 40 })),
        task: t.Optional(t.String({ maxLength: 500 })),
        checkpoint: t.Optional(t.String({ maxLength: 80 })),
      }),
      response: {
        200: Worker,
        401: ErrorResponse,
        402: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
        502: ErrorResponse,
        503: ErrorResponse,
      },
    },
    async ({ user, body, status }) => {
      try {
        const w = await forkWorker(user.id, {
          label: body.label,
          task: body.task,
          checkpointId: body.checkpoint,
        })
        const desktopId = await ownDesktopId(user.id)
        if (desktopId)
          await recordAuditEvent({
            desktopId,
            userId: user.id,
            actor: "human",
            tool: "desktop.fork",
            summary: `forked worker "${w.label}" (${w.id.slice(0, 8)})`,
          })
        return w
      } catch (e) {
        if (e instanceof WorkerError)
          return status(CODE_STATUS[e.code], {
            code: e.code,
            message: e.message,
          })
        throw e
      }
    }
  )
  .post(
    "/:id/stop",
    {
      auth: true,
      params: t.Object({ id: t.String({ maxLength: 64 }) }),
      response: { 200: Worker, 401: ErrorResponse, 404: ErrorResponse },
    },
    async ({ user, params, status }) => {
      try {
        const w = await stopWorker(user.id, params.id)
        const desktopId = await ownDesktopId(user.id)
        if (desktopId)
          await recordAuditEvent({
            desktopId,
            userId: user.id,
            actor: "human",
            tool: "desktop.worker.stop",
            summary: `stopped worker "${w.label}" (${w.id.slice(0, 8)})`,
          })
        return w
      } catch (e) {
        if (e instanceof WorkerError)
          return status(404, { code: e.code, message: e.message })
        throw e
      }
    }
  )
