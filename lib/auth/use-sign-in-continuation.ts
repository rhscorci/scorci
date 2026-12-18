"use client"

import { useAuth } from "@better-auth-ui/react"
import { useCallback } from "react"
import {
  isTwoFactorRedirect,
  storeTwoFactorMethods,
  TWO_FACTOR_PLUGIN_ID
} from "./two-factor-methods"

/**
 * Resolve what happens after a sign-in request succeeds.
 *
 * Better Auth withholds the session when a second factor is required and
 * answers with `{ twoFactorRedirect: true, twoFactorMethods }` instead, so no
 * sign-in strategy may navigate to `redirectTo` unconditionally. This hook is
 * the single place that decision lives — every password-based form calls it
 * from `onSuccess`.
 *
 * The enabled methods are stashed in session storage (names only, never a
 * code or token) and `redirectTo` rides along in the query string so the
 * challenge view can finish the original navigation.
 *
 * The two-factor plugin is looked up by its stable id, so sign-in forms stay
 * installable without either the two-factor components or a matching release
 * of `@better-auth-ui/core`.
 *
 * @returns A callback taking the resolved data of a sign-in mutation.
 */
export function useSignInContinuation() {
  const { basePaths, navigate, plugins, redirectTo } = useAuth()

  const twoFactorPath = plugins.find(
    (plugin) => plugin.id === TWO_FACTOR_PLUGIN_ID
  )?.viewPaths?.auth?.["twoFactor"]

  return useCallback(
    (data: unknown) => {
      if (twoFactorPath && isTwoFactorRedirect(data)) {
        storeTwoFactorMethods(data.twoFactorMethods)

        navigate({
          to: `${basePaths.auth}/${twoFactorPath}?redirectTo=${encodeURIComponent(redirectTo)}`
        })
        return
      }

      // An OAuth sign-in (an MCP client asking for access) answers with the
      // authorize URL to resume. Follow it so the consent screen appears
      // instead of the dashboard.
      const resume = oauthResumeUrl(data)
      if (resume) {
        window.location.assign(resume)
        return
      }

      navigate({ to: redirectTo })
    },
    [basePaths.auth, navigate, redirectTo, twoFactorPath]
  )
}

export function oauthResumeUrl(data: unknown): string | null {
  if (!data || typeof data !== "object") return null
  const { redirect, url } = data as { redirect?: unknown; url?: unknown }
  if (redirect !== true || typeof url !== "string" || url.length === 0) {
    return null
  }
  try {
    // The URL comes from our own auth server, which already checked the
    // client's registered redirect; only refuse non-web schemes.
    const target = new URL(url, window.location.origin)
    return target.protocol === "https:" || target.protocol === "http:"
      ? target.toString()
      : null
  } catch {
    return null
  }
}
