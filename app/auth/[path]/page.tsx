import { viewPaths } from "@better-auth-ui/core"
import { notFound } from "next/navigation"

import { AuthScreen } from "@/components/auth-screen"
import { ksSans, ksSerif } from "@/components/scorci/fonts"

const authPaths = new Set<string>([
  ...Object.values(viewPaths.auth),
  "accept-invitation",
  "oauth-consent",
  "oauth-sign-up",
  "oauth-select-account",
])

export default async function AuthPage({
  params,
}: {
  params: Promise<{ path: string }>
}) {
  const { path } = await params

  if (!authPaths.has(path)) {
    notFound()
  }

  return (
    <AuthScreen
      path={path}
      fontClass={`${ksSerif.variable} ${ksSans.variable}`}
    />
  )
}
