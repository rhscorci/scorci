import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"

import { framingHeaders } from "./lib/security-headers"

export function proxy(request: NextRequest) {
  const response = NextResponse.next()
  if (request.nextUrl.pathname.startsWith("/api/desktop/vnc/")) {
    return response
  }

  for (const header of framingHeaders(
    {
      NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
      NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY,
      NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
      BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
      E2B_SANDBOX_URL: process.env.E2B_SANDBOX_URL,
      MICROSANDBOX_VNC_HOST: process.env.MICROSANDBOX_VNC_HOST,
    },
    process.env.NODE_ENV
  )) {
    response.headers.set(header.key, header.value)
  }

  return response
}
