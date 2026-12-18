"use client"

import { useEffect, useRef } from "react"

import { authClient } from "@/lib/auth-client"
import { syncPostHogIdentity } from "@/lib/posthog-browser"

export function PostHogUser() {
  const { data, isPending } = authClient.useSession()
  const knownUserId = useRef<string | null>(null)
  const userId = data?.user.id ?? null

  useEffect(() => {
    let cancelled = false
    void syncPostHogIdentity({
      userId,
      sessionPending: isPending,
      knownUserId: knownUserId.current,
    }).then((next) => {
      if (!cancelled) knownUserId.current = next
    })
    return () => {
      cancelled = true
    }
  }, [isPending, userId])

  return null
}
