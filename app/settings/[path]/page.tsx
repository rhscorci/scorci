import { viewPaths } from "@better-auth-ui/core"
import { ensureSessionServer } from "@better-auth-ui/core/server"
import { dehydrate } from "@tanstack/react-query"
import { headers } from "next/headers"
import { notFound, redirect } from "next/navigation"

import { SettingsScreen } from "@/components/auth-screen"
import { getQueryClient } from "@/lib/query-client"
import { SETTINGS_BILLING_ENABLED } from "@/lib/settings-billing"
import { auth } from "@/server/auth"

const settingsPaths = new Set<string>([
  ...Object.values(viewPaths.settings),
  "organizations",
  "billing",
  "alerts",
  "vault",
])

export default async function SettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ path: string }>
  searchParams: Promise<{ menu?: string | string[] }>
}) {
  const { path } = await params
  const { menu } = await searchParams
  const openMenu = menu === "1"

  if (path === "billing" && !SETTINGS_BILLING_ENABLED) {
    redirect("/settings/account")
  }

  if (!settingsPaths.has(path)) {
    notFound()
  }

  const queryClient = getQueryClient()
  const session = await ensureSessionServer(queryClient, auth, {
    headers: await headers(),
  })

  if (!session) {
    const redirectTo = encodeURIComponent(
      openMenu ? `/settings/${path}?menu=1` : `/settings/${path}`
    )
    redirect(`/auth/sign-in?redirectTo=${redirectTo}`)
  }

  return (
    <SettingsScreen
      path={path}
      state={dehydrate(queryClient)}
      openMenu={openMenu}
    />
  )
}
