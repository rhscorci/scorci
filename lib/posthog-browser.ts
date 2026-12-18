import { posthogIdentityAction, isVncDocumentPath } from "@/lib/posthog"
import { readPostHogClientConfig } from "@/lib/security-headers"

type PostHogClient = typeof import("posthog-js").default

let client: Promise<PostHogClient | null> = Promise.resolve(null)

export function startPostHog(pathname: string): void {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY
  if (!key || isVncDocumentPath(pathname)) return

  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST
  client = import("posthog-js").then(({ default: posthog }) => {
    const config = readPostHogClientConfig({
      NEXT_PUBLIC_POSTHOG_KEY: key,
      NEXT_PUBLIC_POSTHOG_HOST: host,
    })
    if (!config.enabled) return null
    posthog.init(config.key, {
      api_host: config.apiHost,
      ui_host: config.uiHost,
      defaults: "2026-08-30",
    })
    return posthog
  })
}

export async function syncPostHogIdentity(input: {
  userId: string | null
  sessionPending: boolean
  knownUserId: string | null
}): Promise<string | null> {
  if (!process.env.NEXT_PUBLIC_POSTHOG_KEY) return input.knownUserId

  const posthog = await client
  if (!posthog) return input.knownUserId

  const decision = posthogIdentityAction({
    userId: input.userId,
    sessionPending: input.sessionPending,
    knownUserId: input.knownUserId,
    sdkIdentified: posthog._isIdentified(),
  })

  if (decision.action === "identify" && input.userId) {
    posthog.identify(input.userId)
  }
  if (decision.action === "reset") posthog.reset()

  return decision.knownUserId
}
