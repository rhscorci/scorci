import { Elysia, t } from "elysia"

import { env } from "@/server/env"
import {
  INBOX,
  MAX_TRANSFER_BYTES,
  mimeFor,
  safeFileName,
  verifyFileLink,
} from "@/server/lib/desktop-files"
import {
  listDesktopFiles,
  readDesktopFile,
  writeDesktopFile,
} from "@/server/lib/desktop-files-service"
import { requireAuth } from "@/server/lib/require-auth"

const ErrorResponse = t.Object({ code: t.String(), message: t.String() })
const Entry = t.Object({
  name: t.String(),
  kind: t.Union([t.Literal("file"), t.Literal("dir"), t.Literal("link")]),
  size: t.Number(),
  modifiedAt: t.String(),
})

/** Always a download, never rendered on our origin. */
function attachment(name: string, bytes: Buffer): Response {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_")
  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": mimeFor(name),
      "content-length": String(bytes.length),
      "content-disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  })
}

/** Move files between your computer and the desktop's home folder. */
export const fileRoutes = new Elysia({ prefix: "/files" })
  /* Signed, short-lived link an agent can hand to its client. No session needed. */
  .get(
    "/link",
    { query: t.Object({ token: t.String({ maxLength: 4096 }) }) },
    async ({ query, status }) => {
      const claim = verifyFileLink(env.BETTER_AUTH_SECRET, query.token)
      if (!claim)
        return status(410, {
          code: "FILE_LINK",
          message: "This link expired or is not valid.",
        })
      const result = await readDesktopFile(claim.userId, claim.path, {
        actor: "agent",
        tool: "file.link",
      })
      if (!result.ok)
        return status(result.status, {
          code: "FILE_LINK",
          message: result.message,
        })
      return attachment(result.name, result.bytes)
    }
  )
  .use(requireAuth)
  .get(
    "/",
    {
      auth: true,
      query: t.Object({ dir: t.Optional(t.String({ maxLength: 1024 })) }),
      response: {
        200: t.Object({ dir: t.String(), entries: t.Array(Entry) }),
        400: ErrorResponse,
        401: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
        413: ErrorResponse,
        502: ErrorResponse,
        503: ErrorResponse,
      },
    },
    async ({ user, query, status }) => {
      const result = await listDesktopFiles(user.id, query.dir ?? "~/Downloads")
      if (!result.ok)
        return status(result.status, { code: "FILES", message: result.message })
      return { dir: result.dir, entries: result.entries }
    }
  )
  .get(
    "/download",
    { auth: true, query: t.Object({ path: t.String({ maxLength: 1024 }) }) },
    async ({ user, query, status }) => {
      const result = await readDesktopFile(user.id, query.path, {
        actor: "human",
        tool: "file.download",
      })
      if (!result.ok)
        return status(result.status, { code: "FILES", message: result.message })
      return attachment(result.name, result.bytes)
    }
  )
  .post(
    "/upload",
    {
      auth: true,
      body: t.Object({
        file: t.File({ maxSize: MAX_TRANSFER_BYTES }),
        overwrite: t.Optional(t.BooleanString()),
      }),
      response: {
        200: t.Object({ path: t.String(), size: t.Number() }),
        400: ErrorResponse,
        401: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
        413: ErrorResponse,
        502: ErrorResponse,
        503: ErrorResponse,
      },
    },
    async ({ user, body, status }) => {
      const name = safeFileName(body.file.name)
      const bytes = Buffer.from(await body.file.arrayBuffer())
      const result = await writeDesktopFile(
        user.id,
        `${INBOX}/${name}`,
        bytes,
        {
          overwrite: body.overwrite === true,
          actor: "human",
          tool: "file.upload",
        }
      )
      if (!result.ok)
        return status(result.status, { code: "FILES", message: result.message })
      return { path: result.path, size: result.size }
    }
  )
