import "server-only"

import { and, count, eq, gte, inArray, ne } from "drizzle-orm"

import {
  PLAN_CATALOG,
  PLAN_RANK,
  entitlementsForRuntime,
  getPlanEntitlements,
  normalizePlanId,
  type EntitlementSummary,
  type PlanId,
} from "@/lib/plans"
import { db } from "@/server/db"
import {
  desktopAuditLog,
  desktopSnapshot,
  member,
  subscription,
} from "@/server/db/schema"
import { env } from "@/server/env"
import { isHolder } from "@/server/lib/holder"
import type { OrgEntitlementDto } from "@/server/routes/desktop/model"

export function isStripeConfigured(): boolean {
  return Boolean(env.STRIPE_SECRET_KEY.trim())
}

export function isSubscriptionEntitled(
  status: string | null | undefined
): boolean {
  return status === "active" || status === "trialing"
}

function startOfUtcDay(): Date {
  const now = new Date()
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  )
}

export async function resolveUserEntitlements(
  userId: string,
  activeOrganizationId?: string | null
): Promise<EntitlementSummary> {
  const dayStart = startOfUtcDay()

  const [memberships, mcpCountRows, snapshotCountRows] = await Promise.all([
    db
      .select({ organizationId: member.organizationId })
      .from(member)
      .where(eq(member.userId, userId)),
    db
      .select({ total: count() })
      .from(desktopAuditLog)
      .where(
        and(
          eq(desktopAuditLog.userId, userId),
          eq(desktopAuditLog.actor, "agent"),
          ne(desktopAuditLog.status, "blocked"),
          gte(desktopAuditLog.createdAt, dayStart)
        )
      ),
    db
      .select({ total: count() })
      .from(desktopSnapshot)
      .where(eq(desktopSnapshot.userId, userId)),
  ])

  const orgIds = memberships.map((m) => m.organizationId)
  const referenceIds = [userId, ...orgIds]

  const activeSubs =
    referenceIds.length > 0
      ? await db
          .select()
          .from(subscription)
          .where(
            and(
              inArray(subscription.referenceId, referenceIds),
              inArray(subscription.status, ["active", "trialing"])
            )
          )
      : []

  let bestPlanId: PlanId = "free"
  let bestSource: EntitlementSummary["source"] = "free"
  let bestStatus: string | null = null
  let bestOrgId: string | null = null
  let bestSeats: number | null = null

  for (const sub of activeSubs) {
    const candidatePlan = normalizePlanId(sub.plan)
    if (candidatePlan === "free") continue

    const isUserSub = sub.referenceId === userId
    const isPreferredOrg =
      Boolean(activeOrganizationId) && sub.referenceId === activeOrganizationId

    const currentRank = PLAN_RANK[bestPlanId]
    const candidateRank = PLAN_RANK[candidatePlan]

    const shouldReplace =
      candidateRank > currentRank ||
      (candidateRank === currentRank &&
        ((isPreferredOrg && bestOrgId !== activeOrganizationId) ||
          (!isUserSub && bestSource === "user")))

    if (shouldReplace) {
      bestPlanId = candidatePlan
      bestSource = isUserSub ? "user" : "organization"
      bestStatus = sub.status
      bestOrgId = isUserSub ? null : sub.referenceId
      bestSeats = sub.seats ?? null
    }
  }

  // $SCRC holder unlock: a linked wallet holding enough lifts a free account to Personal
  if (bestPlanId === "free" && (await isHolder(userId).catch(() => false))) {
    bestPlanId = "personal"
    bestSource = "holder"
  }

  const limits = entitlementsForRuntime(
    getPlanEntitlements(bestPlanId),
    env.NODE_ENV
  )

  return {
    planId: bestPlanId,
    planName: limits.name,
    subscriptionStatus: bestStatus,
    source: bestSource,
    sourceOrganizationId: bestOrgId,
    seats: bestSeats,
    limits,
    usage: {
      mcpCallsToday: Number(mcpCountRows[0]?.total ?? 0),
      snapshotCount: Number(snapshotCountRows[0]?.total ?? 0),
    },
  }
}

export async function resolveOrgEntitlement(
  organizationId: string
): Promise<OrgEntitlementDto> {
  const [subs, memberCountRows] = await Promise.all([
    db
      .select()
      .from(subscription)
      .where(
        and(
          eq(subscription.referenceId, organizationId),
          eq(subscription.plan, "team"),
          inArray(subscription.status, ["active", "trialing"])
        )
      )
      .limit(1),
    db
      .select({ total: count() })
      .from(member)
      .where(eq(member.organizationId, organizationId)),
  ])

  const teamSub = subs[0]
  const memberCount = Number(memberCountRows[0]?.total ?? 0)
  const hasTeam = Boolean(teamSub)

  return {
    planId: hasTeam ? "team" : "free",
    subscriptionStatus: teamSub?.status ?? null,
    seatsLimit: hasTeam
      ? Math.max(teamSub.seats ?? memberCount, memberCount)
      : PLAN_CATALOG.free.maxOrgSeatsDefault,
    maxMembers: hasTeam ? 100 : PLAN_CATALOG.free.maxOrgSeatsDefault,
    memberCount,
    sharedTakeoverEnabled: hasTeam,
  }
}
