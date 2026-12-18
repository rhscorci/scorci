import "server-only"

import { headers } from "next/headers"

import { MCP_PATH } from "@/lib/mcp-path"
import { PLAN_CATALOG } from "@/lib/plans"
import { auth } from "@/server/auth"
import type {
  DesktopResponse,
  TeamDesktopsResponse,
} from "@/server/routes/desktop/model"
import {
  getDesktopForUser,
  getTeamMemberDesktop,
  listTeamDesktops,
} from "@/server/routes/desktop/service"

export async function getServerSession() {
  return auth.api.getSession({
    headers: await headers(),
  })
}

function buildFallbackDesktop(
  userId: string,
  fallbackUser?: { name: string; email: string }
): DesktopResponse {
  return {
    desktop: null,
    auditLogs: [],
    snapshots: [],
    entitlement: {
      planId: "free",
      planName: PLAN_CATALOG.free.name,
      subscriptionStatus: null,
      source: "free",
      sourceOrganizationId: null,
      seats: null,
      limits: PLAN_CATALOG.free,
      usage: {
        mcpCallsToday: 0,
        snapshotCount: 0,
      },
    },
    runtimeConfigured: false,
    stripeConfigured: false,
    mcpUrl: MCP_PATH,
    owner: {
      id: userId,
      name: fallbackUser?.name ?? "user",
      email: fallbackUser?.email ?? "",
    },
    viewerRole: "owner",
    readOnly: true,
    canTakeover: true,
    pendingHelp: [],
  }
}

export async function getInitialDesktop(
  userId: string,
  options?: {
    activeOrganizationId?: string | null
    memberUserId?: string | null
    fallbackUser?: { name: string; email: string }
  }
): Promise<{ data: DesktopResponse; loadError: string | null }> {
  const activeOrganizationId = options?.activeOrganizationId ?? null
  const memberUserId = options?.memberUserId ?? null

  try {
    if (memberUserId && memberUserId !== userId && activeOrganizationId) {
      const teamResult = await getTeamMemberDesktop(
        userId,
        activeOrganizationId,
        memberUserId
      )
      if (teamResult.ok) {
        return { data: teamResult.data, loadError: null }
      }
      const ownData = await getDesktopForUser(userId, activeOrganizationId)
      return { data: ownData, loadError: teamResult.message }
    }

    const data = await getDesktopForUser(userId, activeOrganizationId)
    return { data, loadError: null }
  } catch (error) {
    return {
      data: buildFallbackDesktop(userId, options?.fallbackUser),
      loadError:
        error instanceof Error
          ? error.message
          : "Failed to load desktop state. Run database migrations if needed.",
    }
  }
}

export async function getInitialTeamDesktops(
  userId: string,
  activeOrganizationId: string | null
): Promise<TeamDesktopsResponse | null> {
  if (!activeOrganizationId) return null
  try {
    const result = await listTeamDesktops(userId, activeOrganizationId)
    return result.ok ? result.data : null
  } catch {
    return null
  }
}
