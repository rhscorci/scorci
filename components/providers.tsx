"use client"

import { QueryClientProvider } from "@tanstack/react-query"
import Link from "next/link"
import { useRouter } from "next/navigation"
import type { ReactNode } from "react"

import { AuthProvider } from "@/components/auth/auth-provider"
import { PostHogUser } from "@/components/posthog-user"
import { alertsPlugin } from "@/lib/auth/alerts-plugin"
import { billingPlugin } from "@/lib/auth/billing-plugin"
import { oauthProviderPlugin } from "@/lib/auth/oauth-provider-plugin"
import { organizationPlugin } from "@/lib/auth/organization-plugin"
import { vaultPlugin } from "@/lib/auth/vault-plugin"
import { authClient } from "@/lib/auth-client"
import { scorciBillingAdapter } from "@/lib/billing-adapter"
import { getQueryClient } from "@/lib/query-client"

export function Providers({ children }: { children: ReactNode }) {
  const queryClient = getQueryClient()
  const router = useRouter()

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider
        authClient={authClient}
        queryClient={queryClient}
        plugins={[
          oauthProviderPlugin(),
          vaultPlugin(),
          alertsPlugin(),
          organizationPlugin({ teams: true }),
          billingPlugin({
            adapter: scorciBillingAdapter,
            user: true,
            organization: true,
          }),
        ]}
        socialProviders={
          process.env.NEXT_PUBLIC_X_LOGIN === "1" ? ["twitter"] : []
        }
        redirectTo="/desktop"
        emailAndPassword={{
          enabled: true,
          forgotPassword: process.env.NEXT_PUBLIC_EMAIL_RESET === "1",
          requireEmailVerification: false,
        }}
        navigate={({ to, replace }) =>
          replace ? router.replace(to) : router.push(to)
        }
        Link={Link}
      >
        <PostHogUser />
        {children}
      </AuthProvider>
    </QueryClientProvider>
  )
}
