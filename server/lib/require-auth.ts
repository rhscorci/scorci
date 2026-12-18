import { Elysia } from "elysia"

import { auth } from "@/server/auth"

export const requireAuth = new Elysia({ name: "scorci-auth" }).macro({
  auth: {
    async derive({ status, request: { headers } }) {
      const session = await auth.api.getSession({ headers })
      if (!session) {
        return status(401, {
          code: "UNAUTHORIZED",
          message: "Authentication required",
        })
      }
      return {
        user: session.user,
        session: session.session,
      }
    },
  },
})
