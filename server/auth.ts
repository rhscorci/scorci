import { env as publicEnv } from "@/env"
import { authBasePath } from "@/lib/auth-path"
import { mcpEndpoint } from "@/lib/mcp-path"
import { createAuth } from "./auth.config"
import { db } from "./db"
import { env } from "./env"

function origin(value: string) {
  return new URL(value).origin
}

const appOrigin = origin(publicEnv.NEXT_PUBLIC_APP_URL)
const mcpResourceUrl = mcpEndpoint(appOrigin)

export const auth = createAuth(
  db,
  [...new Set([appOrigin, origin(env.BETTER_AUTH_URL)])],
  {
    mcpResourceUrl,
    appOrigin,
    stripeSecretKey: env.STRIPE_SECRET_KEY,
    stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET,
    stripePricePersonalMonthly: env.STRIPE_PRICE_PERSONAL_MONTHLY,
    stripePriceTeamSeatMonthly: env.STRIPE_PRICE_TEAM_SEAT_MONTHLY,
  }
)

export { authBasePath, mcpResourceUrl }
export type Session = typeof auth.$Infer.Session
