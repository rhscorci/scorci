import { ensureSessionServer } from "@better-auth-ui/core/server"
import { dehydrate } from "@tanstack/react-query"
import { headers } from "next/headers"
import { notFound, redirect } from "next/navigation"

import { OrganizationScreen } from "@/components/auth-screen"
import { getQueryClient } from "@/lib/query-client"
import { auth } from "@/server/auth"

const organizationPaths = new Set<string>([
  "settings",
  "people",
  "teams",
  "billing",
])

export default async function OrganizationPage({
  params,
}: {
  params: Promise<{ path: string }>
}) {
  const { path } = await params

  if (!organizationPaths.has(path)) {
    notFound()
  }

  const queryClient = getQueryClient()
  const session = await ensureSessionServer(queryClient, auth, {
    headers: await headers(),
  })

  if (!session) {
    const redirectTo = encodeURIComponent(`/organization/${path}`)
    redirect(`/auth/sign-in?redirectTo=${redirectTo}`)
  }

  return <OrganizationScreen path={path} state={dehydrate(queryClient)} />
}
