import { eq } from "drizzle-orm"
import { Elysia, t } from "elysia"

import { db } from "@/server/db"
import { desktop } from "@/server/db/schema"
import { requireAuth } from "@/server/lib/require-auth"
import {
  buildRunReport,
  deleteRun,
  getRunByShareToken,
  getRunRow,
  listRuns,
  readFrameImage,
  setRunTitle,
  shareRun,
} from "@/server/lib/replay"

const ErrorResponse = t.Object({ code: t.String(), message: t.String() })
const NotFound = { code: "RUN_NOT_FOUND", message: "Run not found." }

async function ownRun(userId: string, runId: string) {
  const row = await getRunRow(runId)
  return row && row.userId === userId ? row : null
}

function jpeg(buf: Buffer) {
  return new Response(new Uint8Array(buf), {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": "private, max-age=86400",
    },
  })
}

/* Replay + run report for the owner. */
export const runRoutes = new Elysia({ prefix: "/runs" })
  .use(requireAuth)
  .get("/", { auth: true }, async ({ user }) => {
    const [row] = await db
      .select({ id: desktop.id })
      .from(desktop)
      .where(eq(desktop.userId, user.id))
      .limit(1)
    return row ? listRuns(row.id, 30) : []
  })
  .get(
    "/:id",
    { auth: true, params: t.Object({ id: t.String({ maxLength: 64 }) }) },
    async ({ user, params, status }) => {
      const row = await ownRun(user.id, params.id)
      if (!row) return status(404, NotFound)
      return { ...(await buildRunReport(row)), shareToken: row.shareToken }
    }
  )
  .get(
    "/:id/frames/:frameId",
    {
      auth: true,
      params: t.Object({
        id: t.String({ maxLength: 64 }),
        frameId: t.String({ maxLength: 64 }),
      }),
    },
    async ({ user, params, status }) => {
      const row = await ownRun(user.id, params.id)
      if (!row) return status(404, NotFound)
      const buf = await readFrameImage(row.id, params.frameId)
      return buf
        ? jpeg(buf)
        : status(404, {
            code: "FRAME_NOT_FOUND",
            message: "No image for this step.",
          })
    }
  )
  .patch(
    "/:id",
    {
      auth: true,
      params: t.Object({ id: t.String({ maxLength: 64 }) }),
      body: t.Object({
        title: t.Optional(t.String({ maxLength: 120 })),
        shared: t.Optional(t.Boolean()),
      }),
      response: {
        200: t.Object({ shareToken: t.Nullable(t.String()) }),
        401: ErrorResponse,
        404: ErrorResponse,
      },
    },
    async ({ user, params, body, status }) => {
      const row = await ownRun(user.id, params.id)
      if (!row) return status(404, NotFound)
      if (body.title !== undefined) await setRunTitle(row.id, body.title)
      const shareToken =
        body.shared === undefined
          ? row.shareToken
          : await shareRun(row.id, body.shared)
      return { shareToken }
    }
  )
  .delete(
    "/:id",
    { auth: true, params: t.Object({ id: t.String({ maxLength: 64 }) }) },
    async ({ user, params, status }) => {
      const row = await ownRun(user.id, params.id)
      if (!row) return status(404, NotFound)
      await deleteRun(row.id)
      return { ok: true }
    }
  )

/* Public replay by share link: the report and frames, never the owner's identity. */
export const replayRoutes = new Elysia({ prefix: "/replay" })
  .get(
    "/:token",
    { params: t.Object({ token: t.String({ maxLength: 64 }) }) },
    async ({ params, status }) => {
      const row = await getRunByShareToken(params.token)
      if (!row) return status(404, NotFound)
      return buildRunReport(row)
    }
  )
  .get(
    "/:token/frames/:frameId",
    {
      params: t.Object({
        token: t.String({ maxLength: 64 }),
        frameId: t.String({ maxLength: 64 }),
      }),
    },
    async ({ params, status }) => {
      const row = await getRunByShareToken(params.token)
      if (!row) return status(404, NotFound)
      const buf = await readFrameImage(row.id, params.frameId)
      return buf
        ? jpeg(buf)
        : status(404, {
            code: "FRAME_NOT_FOUND",
            message: "No image for this step.",
          })
    }
  )
