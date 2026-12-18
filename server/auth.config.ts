import { cimd } from "@better-auth/cimd"
import { fetchClientMetadataResource } from "@better-auth/cimd/node"
import { mcp } from "@better-auth/mcp"
import { stripe } from "@better-auth/stripe"
import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { and, eq, inArray } from "drizzle-orm"
import type { NodePgDatabase } from "drizzle-orm/node-postgres"
import { jwt, organization } from "better-auth/plugins"
import Stripe from "stripe"

import { authBasePath } from "@/lib/auth-path"
import { mcpEndpoint } from "@/lib/mcp-path"
import { PLAN_CATALOG } from "@/lib/plans"

import * as schema from "./db/schema"
import { mailerConfigured, renderMail, sendMail } from "./lib/mailer"

export type CreateAuthOptions = {
  mcpResourceUrl?: string
  appOrigin?: string
  stripeSecretKey?: string
  stripeWebhookSecret?: string
  stripePricePersonalMonthly?: string
  stripePriceTeamSeatMonthly?: string
}

export function createAuth(
  database: NodePgDatabase<typeof schema>,
  trustedOrigins: string[],
  options: CreateAuthOptions | string = {}
) {
  const opts: CreateAuthOptions =
    typeof options === "string" ? { mcpResourceUrl: options } : options
  const mcpResourceUrl =
    opts.mcpResourceUrl ?? mcpEndpoint("http://localhost:3000")
  const appOrigin = (
    opts.appOrigin ??
    trustedOrigins[0] ??
    "http://localhost:3000"
  ).replace(/\/$/, "")
  const stripeKey = opts.stripeSecretKey?.trim() ?? ""
  const stripeWebhookSecret =
    opts.stripeWebhookSecret?.trim() || "whsec_scorci_unconfigured"
  const personalPriceId =
    opts.stripePricePersonalMonthly?.trim() || "price_personal_monthly"
  const teamPriceId =
    opts.stripePriceTeamSeatMonthly?.trim() || "price_team_seat_monthly"

  const stripeClient = new Stripe(stripeKey || "sk_test_scorci_unconfigured")

  return betterAuth({
    basePath: authBasePath,
    trustedOrigins,
    emailAndPassword: {
      enabled: true,
      // Open email sign-up so people can join before X keys exist.
      disableSignUp: false,
      requireEmailVerification: false,
      minPasswordLength: 8,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      ...(mailerConfigured()
        ? {
            async sendResetPassword({ user, url }) {
              const mail = renderMail({
                heading: "Reset your password",
                body: "Someone asked to reset the password for your Scorci account. If it was you, choose a new one below. The link works for one hour.",
                action: "Choose a new password",
                url,
                footnote:
                  "If you did not ask for this, ignore this email and your password stays the same.",
              })
              void sendMail({
                to: user.email,
                subject: "Reset your Scorci password",
                ...mail,
              })
            },
          }
        : {}),
    },
    account: {
      accountLinking: {
        enabled: true,
        disableImplicitLinking: true,
        requireLocalEmailVerified: true,
        trustedProviders: [],
      },
    },
    socialProviders:
      process.env.TWITTER_CLIENT_ID && process.env.TWITTER_CLIENT_SECRET
        ? {
            twitter: {
              clientId: process.env.TWITTER_CLIENT_ID,
              clientSecret: process.env.TWITTER_CLIENT_SECRET,
            },
          }
        : {},
    plugins: [
      jwt(),
      organization({
        allowUserToCreateOrganization: true,
        organizationLimit: 5,
        teams: {
          enabled: true,
        },
        invitationExpiresIn: 60 * 60 * 24 * 7,
        cancelPendingInvitationsOnReInvite: true,
        async membershipLimit(_user, org) {
          const [teamSub] = await database
            .select({ id: schema.subscription.id })
            .from(schema.subscription)
            .where(
              and(
                eq(schema.subscription.referenceId, org.id),
                eq(schema.subscription.plan, "team"),
                inArray(schema.subscription.status, ["active", "trialing"])
              )
            )
            .limit(1)
          return teamSub ? 100 : PLAN_CATALOG.free.maxOrgSeatsDefault
        },
        async sendInvitationEmail(data) {
          const inviteUrl = `${appOrigin}/auth/accept-invitation?invitationId=${encodeURIComponent(data.id)}`
          const inviter = data.inviter.user.name || data.inviter.user.email
          const mail = renderMail({
            heading: `Join ${data.organization.name} on Scorci`,
            body: `${inviter} invited you to the ${data.organization.name} workspace as ${data.role}. Accept to share its desktops and audit tape. The invitation lasts seven days.`,
            action: "Accept invitation",
            url: inviteUrl,
            footnote:
              "If you were not expecting this, you can ignore it. Nothing happens until you accept.",
          })
          const sent = await sendMail({
            to: data.email,
            subject: `${inviter} invited you to ${data.organization.name}`,
            ...mail,
          })
          if (!sent) {
            console.info(
              `[scorci:invite] ${data.email} (${data.role}) to "${data.organization.name}": ${inviteUrl}`
            )
          }
        },
      }),
      stripe({
        stripeClient,
        stripeWebhookSecret,
        createCustomerOnSignUp: Boolean(stripeKey),
        organization: {
          enabled: true,
        },
        subscription: {
          enabled: true,
          plans: [
            {
              name: "personal",
              priceId: personalPriceId,
              freeTrial: {
                days: 7,
              },
              limits: {
                desktops: 1,
                snapshots: 10,
                auditRetentionDays: 30,
              },
            },
            {
              name: "team",
              priceId: teamPriceId,
              seatPriceId: teamPriceId,
              limits: {
                desktopsPerSeat: 1,
                snapshots: 25,
                auditRetentionDays: 90,
              },
            },
          ],
          async authorizeReference({ user, referenceId, action }, ctx) {
            if (referenceId === user.id) return true
            const membership = await ctx.context.adapter.findOne<{
              role: string
            }>({
              model: "member",
              where: [
                { field: "organizationId", value: referenceId },
                { field: "userId", value: user.id },
              ],
            })
            if (!membership) return false
            if (action === "list-subscription") return true
            const roles = membership.role.split(",").map((r) => r.trim())
            return roles.includes("owner") || roles.includes("admin")
          },
        },
      }),
      mcp({
        loginPage: "/auth/sign-in",
        consentPage: "/auth/oauth-consent",
        resource: mcpResourceUrl,
        allowPublicClientPrelogin: true,
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        // CLI clients (Codex, Cursor, Claude Code) register http://localhost callbacks
        // without sending application_type; treat those as native instead of rejecting them.
        clientRegistrationDefaultApplicationType: "infer",
        scopes: [
          "openid",
          "profile",
          "email",
          "offline_access",
          "desktop:read",
          "desktop:write",
        ],
      }),
      cimd({
        fetchClientMetadataResource,
        metadataProfile: "mcp-2026-07-28",
      }),
    ],
    database: drizzleAdapter(database, {
      provider: "pg",
      schema,
    }),
  })
}
