import { Elysia, t } from "elysia"

import { requireAuth } from "@/server/lib/require-auth"
import {
  createSecret,
  deleteSecret,
  listSecrets,
  updateSecret,
} from "@/server/lib/vault-service"

const Kind = t.Union([t.Literal("login"), t.Literal("totp"), t.Literal("text")])
const Secret = t.Object({
  id: t.String(),
  name: t.String(),
  kind: Kind,
  hosts: t.Array(t.String()),
  hint: t.Nullable(t.String()),
  useCount: t.Number(),
  lastUsedAt: t.Nullable(t.String()),
  lastUsedHost: t.Nullable(t.String()),
  createdAt: t.String(),
})
const ErrorResponse = t.Object({ code: t.String(), message: t.String() })
const Hosts = t.Array(t.String({ maxLength: 253 }), { maxItems: 10 })

/* Values go in, never come out: every response is names, sites and usage. */
export const vaultRoutes = new Elysia({ prefix: "/vault" })
  .use(requireAuth)
  .get(
    "/secrets",
    { auth: true, response: { 200: t.Array(Secret), 401: ErrorResponse } },
    ({ user }) => listSecrets(user.id)
  )
  .post(
    "/secrets",
    {
      auth: true,
      body: t.Object({
        name: t.String({ maxLength: 48 }),
        kind: Kind,
        hosts: Hosts,
        username: t.Optional(t.String({ maxLength: 256 })),
        password: t.Optional(t.String({ maxLength: 512 })),
        totp: t.Optional(t.String({ maxLength: 512 })),
        value: t.Optional(t.String({ maxLength: 4096 })),
      }),
      response: {
        200: Secret,
        400: ErrorResponse,
        401: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
    async ({ user, body, status }) => {
      const result = await createSecret(user.id, body)
      if (!result.ok)
        return status(result.status, { code: "VAULT", message: result.message })
      return result.secret
    }
  )
  .patch(
    "/secrets/:id",
    {
      auth: true,
      params: t.Object({ id: t.String({ maxLength: 64 }) }),
      body: t.Object({
        hosts: t.Optional(Hosts),
        username: t.Optional(t.String({ maxLength: 256 })),
        password: t.Optional(t.String({ maxLength: 512 })),
        totp: t.Optional(t.String({ maxLength: 512 })),
        value: t.Optional(t.String({ maxLength: 4096 })),
      }),
      response: {
        200: Secret,
        400: ErrorResponse,
        401: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
    async ({ user, params, body, status }) => {
      const result = await updateSecret(user.id, params.id, body)
      if (!result.ok)
        return status(result.status, { code: "VAULT", message: result.message })
      return result.secret
    }
  )
  .delete(
    "/secrets/:id",
    {
      auth: true,
      params: t.Object({ id: t.String({ maxLength: 64 }) }),
      response: {
        200: t.Object({ deletedId: t.String() }),
        401: ErrorResponse,
        404: ErrorResponse,
      },
    },
    async ({ user, params, status }) => {
      const ok = await deleteSecret(user.id, params.id)
      if (!ok)
        return status(404, { code: "VAULT", message: "Secret not found." })
      return { deletedId: params.id }
    }
  )
