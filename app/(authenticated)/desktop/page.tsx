import { redirect } from "next/navigation"

import { DesktopConsole } from "@/components/desktop/desktop-console"
import {
  getInitialDesktop,
  getInitialTeamDesktops,
  getServerSession,
} from "@/lib/desktop.server"

export default async function DesktopPage({
  searchParams,
}: {
  searchParams: Promise<{ member?: string }>
}) {
  const session = await getServerSession()
  if (!session) {
    redirect("/auth/sign-in?redirectTo=%2Fdesktop")
  }

  const { member } = await searchParams
  const activeOrganizationId = session.session.activeOrganizationId ?? null

  const [{ data, loadError }, initialTeamDesktops] = await Promise.all([
    getInitialDesktop(session.user.id, {
      activeOrganizationId,
      memberUserId: member ?? null,
      fallbackUser: {
        name: session.user.name,
        email: session.user.email,
      },
    }),
    getInitialTeamDesktops(session.user.id, activeOrganizationId),
  ])

  return (
    <DesktopConsole
      initialData={data}
      initialError={loadError}
      initialTeamDesktops={initialTeamDesktops}
      activeOrganizationId={activeOrganizationId}
      user={{
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
      }}
    />
  )
}
