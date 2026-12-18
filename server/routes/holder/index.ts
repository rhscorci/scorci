import { Elysia, t } from "elysia"

import { requireAuth } from "@/server/lib/require-auth"
import {
  HolderError,
  holderChallenge,
  holderStatus,
  linkWallet,
  unlinkWallet,
} from "@/server/lib/holder"

const Status = t.Object({
  token: t.Nullable(
    t.Object({ address: t.String(), symbol: t.String(), decimals: t.Number() })
  ),
  minTokens: t.Number(),
  wallet: t.Nullable(
    t.Object({
      address: t.String(),
      balance: t.String(),
      checkedAt: t.String(),
    })
  ),
  eligible: t.Boolean(),
})
const ErrorResponse = t.Object({ code: t.String(), message: t.String() })
const CODE_STATUS = {
  token_not_set: 409,
  bad_signature: 400,
  expired: 400,
  wallet_taken: 409,
  chain_unavailable: 502,
} as const

/* $SCRC holder unlock: link a wallet by signing one message; the Personal plan applies while it holds enough. */
export const holderRoutes = new Elysia({ prefix: "/holder" })
  .use(requireAuth)
  .get(
    "/",
    { auth: true, response: { 200: Status, 401: ErrorResponse } },
    ({ user }) => holderStatus(user.id)
  )
  .post(
    "/challenge",
    {
      auth: true,
      response: { 200: t.Object({ message: t.String() }), 401: ErrorResponse },
    },
    ({ user }) => holderChallenge(user.id)
  )
  .post(
    "/link",
    {
      auth: true,
      body: t.Object({
        address: t.String({ maxLength: 42 }),
        message: t.String({ maxLength: 1000 }),
        signature: t.String({ maxLength: 600 }),
      }),
      response: {
        200: Status,
        400: ErrorResponse,
        401: ErrorResponse,
        409: ErrorResponse,
        502: ErrorResponse,
      },
    },
    async ({ user, body, status }) => {
      try {
        return await linkWallet(
          user.id,
          body.address,
          body.message,
          body.signature
        )
      } catch (e) {
        if (e instanceof HolderError)
          return status(CODE_STATUS[e.code], {
            code: e.code,
            message: e.message,
          })
        throw e
      }
    }
  )
  .post(
    "/refresh",
    { auth: true, response: { 200: Status, 401: ErrorResponse } },
    ({ user }) => holderStatus(user.id, true)
  )
  .delete(
    "/",
    { auth: true, response: { 200: Status, 401: ErrorResponse } },
    ({ user }) => unlinkWallet(user.id)
  )
