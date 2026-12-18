"use client"

import {
  type BillingAdapter,
  type BillingScope,
  type BillingState,
  type BillingUsage,
  type StripeBillingClient,
  createStripeBillingAdapter,
} from "@better-auth-ui/core/plugins/billing"

import { authClient } from "@/lib/auth-client"
import { api } from "@/lib/eden"
import { BILLING_PLANS_ORG, BILLING_PLANS_USER } from "@/lib/plans"
import { settingsBillingPath } from "@/lib/settings-billing"
import type { BillingSummaryResponse } from "@/server/routes/billing"

function scopeAdapter(scope: BillingScope): BillingAdapter {
  const returnPath =
    scope.type === "organization"
      ? "/organization/billing"
      : settingsBillingPath

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- authClient includes stripeClient({ subscription: true }) alongside other Better Auth plugins
  return createStripeBillingAdapter(
    authClient as unknown as StripeBillingClient,
    {
      plans:
        scope.type === "organization" ? BILLING_PLANS_ORG : BILLING_PLANS_USER,
      successUrl: returnPath,
      cancelUrl: returnPath,
      returnUrl: returnPath,
    }
  )
}

async function fetchBillingSummary(
  scope: BillingScope
): Promise<BillingSummaryResponse | null> {
  const res = await api.billing.summary.get({
    query:
      scope.type === "organization"
        ? { organizationId: scope.organizationId }
        : {},
  })
  if (res.error || !res.data) {
    return null
  }
  return res.data as BillingSummaryResponse
}

async function assertStripeConfigured(scope: BillingScope) {
  const summary = await fetchBillingSummary(scope)
  if (summary && !summary.stripeConfigured) {
    throw new Error(
      "Stripe billing is not configured yet. Set STRIPE_SECRET_KEY and Stripe price IDs in .env."
    )
  }
}

export const scorciBillingAdapter: BillingAdapter = {
  id: "scorci-stripe",
  supports: {
    cancel: true,
    restore: true,
    seats: false,
  },
  scopes: {
    user: true,
    organization: true,
  },
  async listPlans(scope) {
    return scope.type === "organization"
      ? BILLING_PLANS_ORG
      : BILLING_PLANS_USER
  },
  async getState(scope, signal): Promise<BillingState> {
    const adapter = scopeAdapter(scope)
    const [stripeState, summary] = await Promise.all([
      adapter
        .getState(scope, signal)
        .catch((): BillingState => ({ usage: [] })),
      fetchBillingSummary(scope),
    ])

    const usage: BillingUsage[] = []
    if (summary) {
      if (scope.type === "user") {
        usage.push({
          id: "mcp-calls",
          label: "Daily MCP tool calls",
          used: summary.entitlement.usage.mcpCallsToday,
          limit: summary.entitlement.limits.dailyMcpCallsLimit ?? undefined,
          unit: "calls",
        })
        usage.push({
          id: "snapshots",
          label: "Desktop snapshots",
          used: summary.entitlement.usage.snapshotCount,
          limit: summary.entitlement.limits.maxSnapshots,
          unit: "snapshots",
        })
      } else if (summary.organization) {
        usage.push({
          id: "seats",
          label: "Team seats",
          used: summary.organization.memberCount,
          limit: summary.organization.seatsLimit,
          unit: "seats",
        })
      }
    }

    return {
      subscription: stripeState.subscription,
      usage,
    }
  },
  async checkout(scope, input) {
    await assertStripeConfigured(scope)
    return scopeAdapter(scope).checkout(scope, input)
  },
  async openPortal(scope) {
    await assertStripeConfigured(scope)
    return scopeAdapter(scope).openPortal(scope)
  },
  async cancel(scope, subscriptionId) {
    await assertStripeConfigured(scope)
    return scopeAdapter(scope).cancel(scope, subscriptionId)
  },
  async restore(scope, subscriptionId) {
    await assertStripeConfigured(scope)
    return scopeAdapter(scope).restore(scope, subscriptionId)
  },
  async updateSeats(scope, subscriptionId, seats) {
    await assertStripeConfigured(scope)
    return scopeAdapter(scope).updateSeats(scope, subscriptionId, seats)
  },
}
