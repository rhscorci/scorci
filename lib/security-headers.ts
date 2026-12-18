export type ResponseHeader = {
  key: string
  value: string
}

export const DEFAULT_POSTHOG_HOST = "https://us.i.posthog.com"

const POSTHOG_ASSET_HOSTS: Record<string, string> = {
  "https://us.i.posthog.com": "https://us-assets.i.posthog.com",
  "https://eu.i.posthog.com": "https://eu-assets.i.posthog.com",
}

export type PostHogPublicEnv = {
  NEXT_PUBLIC_POSTHOG_KEY?: string
  NEXT_PUBLIC_POSTHOG_HOST?: string
  NEXT_PUBLIC_POSTHOG_UI_HOST?: string
}

export type PostHogClientConfig =
  | { enabled: false }
  | { enabled: true; key: string; apiHost: string; uiHost: string }

const POSTHOG_UI_HOSTS = {
  us: "https://us.posthog.com",
  eu: "https://eu.posthog.com",
} as const

function readOptionalOrigin(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim()
  if (!trimmed) return undefined
  try {
    const url = new URL(trimmed)
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined
    return url.origin
  } catch {
    return undefined
  }
}

export type PostHogCspSources = {
  scriptSrc: string[]
  connectSrc: string[]
}

export function readPostHogClientConfig(
  env: PostHogPublicEnv
): PostHogClientConfig {
  const key = env.NEXT_PUBLIC_POSTHOG_KEY?.trim()
  if (!key) return { enabled: false }

  const apiHost = env.NEXT_PUBLIC_POSTHOG_HOST?.trim()
    ? readOptionalOrigin(env.NEXT_PUBLIC_POSTHOG_HOST)
    : DEFAULT_POSTHOG_HOST
  if (!apiHost) return { enabled: false }

  const uiHost =
    readOptionalOrigin(env.NEXT_PUBLIC_POSTHOG_UI_HOST) ??
    (apiHost === "https://eu.i.posthog.com"
      ? POSTHOG_UI_HOSTS.eu
      : POSTHOG_UI_HOSTS.us)

  return { enabled: true, key, apiHost, uiHost }
}

export function posthogCspSources(env: PostHogPublicEnv): PostHogCspSources {
  const config = readPostHogClientConfig(env)
  if (!config.enabled) return { scriptSrc: [], connectSrc: [] }

  const assets = POSTHOG_ASSET_HOSTS[config.apiHost]
  if (!assets) {
    return { scriptSrc: [config.apiHost], connectSrc: [config.apiHost] }
  }

  return {
    scriptSrc: [assets],
    connectSrc: [config.apiHost, assets],
  }
}

export const PRIVATE_PATH_PREFIXES = [
  "/desktop",
  "/settings",
  "/organization",
  "/auth",
  "/api",
  "/mcp",
] as const

type EnvSource = PostHogPublicEnv & {
  NEXT_PUBLIC_APP_URL?: string
  BETTER_AUTH_URL?: string
  E2B_SANDBOX_URL?: string
  MICROSANDBOX_VNC_HOST?: string
}

export function readSiteOrigin(env: EnvSource): string {
  const raw = env.NEXT_PUBLIC_APP_URL || env.BETTER_AUTH_URL
  if (!raw) {
    throw new Error("Set NEXT_PUBLIC_APP_URL or BETTER_AUTH_URL")
  }

  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error("Site URL must be an absolute http(s) URL")
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Site URL must use http or https")
  }

  return url.origin
}

export function sandboxFrameSources(raw?: string): string[] {
  const trimmed = raw?.trim()
  if (!trimmed) return []

  try {
    const url = new URL(trimmed)
    if (url.protocol !== "http:" && url.protocol !== "https:") return []
    const host =
      url.hostname === "127.0.0.1"
        ? "localhost"
        : /^\d{1,3}(\.\d{1,3}){3}$/.test(url.hostname)
          ? `${url.hostname}.sslip.io`
          : url.hostname
    const port = url.port ? `:${url.port}` : ""
    return [...new Set([`${url.protocol}//*.${host}${port}`, url.origin])]
  } catch {
    return []
  }
}

function isLoopbackVncHost(host: string): boolean {
  const value = host.trim().toLowerCase()
  return (
    value === "127.0.0.1" ||
    value === "localhost" ||
    value === "::1" ||
    value === "[::1]"
  )
}

export function microsandboxFrameSources(host?: string): string[] {
  const trimmed = host?.trim()
  if (
    !trimmed ||
    isLoopbackVncHost(trimmed) ||
    !/^[A-Za-z0-9.-]+$/.test(trimmed)
  ) {
    return []
  }
  return [`http://${trimmed}:*`, `https://${trimmed}:*`]
}

const NOVNC_16_INLINE_MODULE_HASH =
  "'sha256-/9PPJp0RDtPobChVxkPiMU+aOqJaic/KxxORSdYVFHE='"

export function vncDocumentContentSecurityPolicy(pageOrigin: string): string {
  const page = new URL(pageOrigin)
  if (page.protocol !== "https:" && page.protocol !== "http:") {
    throw new Error("noVNC page origin must use http or https")
  }
  const socketScheme = page.protocol === "https:" ? "wss:" : "ws:"
  return [
    "default-src 'self'",
    `script-src 'self' ${NOVNC_16_INLINE_MODULE_HASH}`,
    "style-src 'self'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src 'self' ${socketScheme}//${page.host}`,
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ")
}

export function contentSecurityPolicy(options: {
  dev: boolean
  httpsSite: boolean
  origin: string
  extraFrameSrc?: string[]
  posthog?: { scriptSrc: string[]; connectSrc: string[] }
}): string {
  const posthogScript = options.posthog?.scriptSrc.join(" ") ?? ""
  const posthogConnect = options.posthog?.connectSrc.join(" ") ?? ""
  const scriptSrc = [
    options.dev
      ? "'self' 'unsafe-inline' 'unsafe-eval'"
      : "'self' 'unsafe-inline'",
    posthogScript,
  ]
    .filter(Boolean)
    .join(" ")
  const connectSrc = [
    options.dev
      ? `'self' ${options.origin} ws: wss: http://localhost:* http://127.0.0.1:*`
      : `'self' ${options.origin}`,
    posthogConnect,
  ]
    .filter(Boolean)
    .join(" ")
  const baseFrameSrc = options.dev
    ? "'self' https: http://localhost:* http://127.0.0.1:*"
    : "'self' https:"
  const frameSrc = [baseFrameSrc, ...(options.extraFrameSrc ?? [])].join(" ")

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src ${connectSrc}`,
    `frame-src ${frameSrc}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    options.httpsSite ? "upgrade-insecure-requests" : "",
  ]

  return directives.filter(Boolean).join("; ")
}

export function framingHeaders(
  env: EnvSource,
  nodeEnv: string | undefined
): ResponseHeader[] {
  const origin = readSiteOrigin(env)
  const httpsSite = origin.startsWith("https://")
  const dev = nodeEnv !== "production"
  const extraFrameSrc = [
    ...sandboxFrameSources(env.E2B_SANDBOX_URL),
    ...microsandboxFrameSources(env.MICROSANDBOX_VNC_HOST),
  ]
  return [
    {
      key: "Content-Security-Policy",
      value: contentSecurityPolicy({
        dev,
        httpsSite,
        origin,
        extraFrameSrc,
        posthog: posthogCspSources(env),
      }),
    },
    { key: "X-Frame-Options", value: "DENY" },
  ]
}

export function transportSecurityHeaders(env: EnvSource): ResponseHeader[] {
  const httpsSite = readSiteOrigin(env).startsWith("https://")
  const headers: ResponseHeader[] = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value:
        "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
    },
  ]

  if (httpsSite) {
    headers.push({
      key: "Strict-Transport-Security",
      value: "max-age=63072000; includeSubDomains",
    })
  }

  return headers
}

export function securityHeaders(
  env: EnvSource,
  nodeEnv: string | undefined
): ResponseHeader[] {
  return [...framingHeaders(env, nodeEnv), ...transportSecurityHeaders(env)]
}
