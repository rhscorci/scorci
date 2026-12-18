import type { BillingPlan } from "@better-auth-ui/core/plugins/billing"

export type PlanId = "free" | "personal" | "team"

export type PlanEntitlements = {
  id: PlanId
  name: string
  priceMonthlyCents: number
  perSeat: boolean
  trialDays: number
  dailyMcpCallsLimit: number | null
  maxSnapshots: number
  /** Forked desktops that may run at the same time as the main one. */
  maxWorkers: number
  /** How long replay frames and run reports are kept. */
  replayRetentionDays: number
  auditRetentionDays: number
  sandboxTimeoutSeconds: number
  sharedVncWatch: boolean
  sharedVncTakeover: boolean
  maxOrgSeatsDefault: number
}

export type EntitlementSummary = {
  planId: PlanId
  planName: string
  subscriptionStatus: string | null
  source: "free" | "user" | "organization" | "holder"
  sourceOrganizationId: string | null
  seats: number | null
  limits: PlanEntitlements
  usage: {
    mcpCallsToday: number
    snapshotCount: number
  }
}

export const PLAN_RANK: Record<PlanId, number> = {
  free: 0,
  personal: 1,
  team: 2,
}

export const PLAN_CATALOG: Record<PlanId, PlanEntitlements> = {
  free: {
    id: "free",
    name: "Free",
    priceMonthlyCents: 0,
    perSeat: false,
    trialDays: 0,
    dailyMcpCallsLimit: 300,
    maxSnapshots: 3,
    maxWorkers: 0,
    replayRetentionDays: 3,
    auditRetentionDays: 30,
    sandboxTimeoutSeconds: 3600,
    sharedVncWatch: true,
    sharedVncTakeover: false,
    maxOrgSeatsDefault: 2,
  },
  personal: {
    id: "personal",
    name: "Personal",
    priceMonthlyCents: 0, // announced at launch
    perSeat: false,
    trialDays: 7,
    dailyMcpCallsLimit: null,
    maxSnapshots: 10,
    maxWorkers: 3,
    replayRetentionDays: 14,
    auditRetentionDays: 30,
    sandboxTimeoutSeconds: 3600,
    sharedVncWatch: true,
    sharedVncTakeover: false,
    maxOrgSeatsDefault: 2,
  },
  team: {
    id: "team",
    name: "Team",
    priceMonthlyCents: 0, // announced at launch
    perSeat: true,
    trialDays: 0,
    dailyMcpCallsLimit: null,
    maxSnapshots: 25,
    maxWorkers: 5,
    replayRetentionDays: 30,
    auditRetentionDays: 90,
    sandboxTimeoutSeconds: 3600,
    sharedVncWatch: true,
    sharedVncTakeover: true,
    maxOrgSeatsDefault: 5,
  },
}

export function getPlanEntitlements(planId: PlanId): PlanEntitlements {
  return PLAN_CATALOG[planId]
}

export function entitlementsForRuntime(
  limits: PlanEntitlements,
  nodeEnv: "development" | "production"
): PlanEntitlements {
  if (nodeEnv !== "development") return limits
  return { ...limits, dailyMcpCallsLimit: null }
}

export function normalizePlanId(value: string | null | undefined): PlanId {
  if (!value) return "free"
  const lower = value.trim().toLowerCase()
  if (lower === "personal") return "personal"
  if (lower === "team") return "team"
  return "free"
}

export const BILLING_PLANS_USER: BillingPlan[] = [
  {
    id: "personal",
    name: "Personal",
    description:
      "7-day free trial · Unlimited MCP calls, 10 desktop snapshots, and 30-day audit history.",
    highlighted: true,
    prices: [
      {
        id: "personal-monthly",
        amount: 0, // announced at launch
        currency: "usd",
        interval: "month",
      },
    ],
    features: [
      "1 persistent cloud desktop (4 vCPU · 8 GB RAM)",
      "Unlimited MCP tool calls per day",
      "Up to 10 instant checkpoint snapshots",
      "Live browser VNC view & instant cursor takeover",
      "30-day session audit trail",
    ],
  },
]

export const BILLING_PLANS_ORG: BillingPlan[] = [
  {
    id: "team",
    name: "Team",
    description:
      "Per seat · Shared team VNC observation, admin takeover handoff, and 25 snapshots per desktop.",
    highlighted: true,
    seatBased: true,
    prices: [
      {
        id: "team-monthly",
        amount: 0, // announced at launch
        currency: "usd",
        interval: "month",
      },
    ],
    features: [
      "1 persistent cloud desktop per team member",
      "Shared browser VNC observation & admin handoff",
      "Up to 25 instant checkpoint snapshots per desktop",
      "Unlimited MCP tool calls & role controls",
      "90-day session audit trail",
    ],
  },
]
