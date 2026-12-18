import { eq } from "drizzle-orm"
import { Elysia, t } from "elysia"

import { db } from "@/server/db"
import { desktop } from "@/server/db/schema"
import { requireAuth } from "@/server/lib/require-auth"
import { listSteer, sendSteer, STEER_MAX_CHARS } from "@/server/lib/steer"
import { findLiveWorker } from "@/server/lib/workers"

const Message = t.Object({
  id: t.String(),
  workerId: t.Nullable(t.String()),
  text: t.String(),
  createdAt: t.String(),
  deliveredAt: t.Nullable(t.String()),
  reply: t.Nullable(t.String()),
  repliedAt: t.Nullable(t.String()),
})
const ErrorResponse = t.Object({ code: t.String(), message: t.String() })

async function ownDesktopId(userId: string) {
  const [row] = await db
    .select({ id: desktop.id })
    .from(desktop)
    .where(eq(desktop.userId, userId))
    .limit(1)
  return row?.id ?? null
}

/* Steer live: notes from the owner to the agent working on their desktop (or one of its workers). */
export const steerRoutes = new Elysia({ prefix: "/steer" })
  .use(requireAuth)
  .get(
    "/",
    { auth: true, response: { 200: t.Array(Message), 401: ErrorResponse } },
    async ({ user }) => {
      const id = await ownDesktopId(user.id)
      return id ? listSteer(id) : []
    }
  )
  .post(
    "/",
    {
      auth: true,
      body: t.Object({
        text: t.String({ minLength: 1, maxLength: STEER_MAX_CHARS }),
        worker: t.Optional(t.String({ maxLength: 64 })),
      }),
      response: { 200: Message, 401: ErrorResponse, 404: ErrorResponse },
    },
    async ({ user, body, status }) => {
      const desktopId = await ownDesktopId(user.id)
      if (!desktopId)
        return status(404, {
          code: "DESKTOP_NOT_FOUND",
          message: "Start your desktop first.",
        })
      let workerId: string | null = null
      if (body.worker && body.worker !== "main") {
        const w = await findLiveWorker(user.id, body.worker)
        if (!w)
          return status(404, {
            code: "WORKER_NOT_FOUND",
            message: "That worker is not running.",
          })
        workerId = w.id
      }
      return sendSteer({
        desktopId,
        authorUserId: user.id,
        text: body.text,
        workerId,
      })
    }
  )
