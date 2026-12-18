import "server-only"

import {
  oauthProviderAuthServerMetadata,
  oauthProviderOpenIdConfigMetadata,
} from "@better-auth/oauth-provider"

import { auth } from "@/server/auth"

export function handleProtectedResourceMetadata(request: Request) {
  return auth.handler(request)
}

export const handleAuthServerMetadata = oauthProviderAuthServerMetadata(auth)

export const handleOpenIdConfigMetadata =
  oauthProviderOpenIdConfigMetadata(auth)
