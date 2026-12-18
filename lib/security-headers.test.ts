import assert from "node:assert/strict"
import test from "node:test"

import type * as HeadersModule from "./security-headers"

const {
  contentSecurityPolicy,
  microsandboxFrameSources,
  posthogCspSources,
  readPostHogClientConfig,
  securityHeaders,
  vncDocumentContentSecurityPolicy,
} = (await import(
  new URL("./security-headers.ts", import.meta.url).href
)) as typeof HeadersModule

test("a missing PostHog key adds no hosts", () => {
  assert.deepEqual(readPostHogClientConfig({}), { enabled: false })
  assert.deepEqual(readPostHogClientConfig({ NEXT_PUBLIC_POSTHOG_KEY: "  " }), {
    enabled: false,
  })
  assert.deepEqual(posthogCspSources({}), { scriptSrc: [], connectSrc: [] })
})

test("the US ingest host is the default and EU uses the EU asset host", () => {
  assert.deepEqual(
    readPostHogClientConfig({ NEXT_PUBLIC_POSTHOG_KEY: "phc_test" }),
    {
      enabled: true,
      key: "phc_test",
      apiHost: "https://us.i.posthog.com",
      uiHost: "https://us.posthog.com",
    }
  )
  assert.deepEqual(
    readPostHogClientConfig({
      NEXT_PUBLIC_POSTHOG_KEY: "phc_test",
      NEXT_PUBLIC_POSTHOG_HOST: "https://eu.i.posthog.com",
    }),
    {
      enabled: true,
      key: "phc_test",
      apiHost: "https://eu.i.posthog.com",
      uiHost: "https://eu.posthog.com",
    }
  )
  assert.deepEqual(
    posthogCspSources({
      NEXT_PUBLIC_POSTHOG_KEY: "phc_test",
      NEXT_PUBLIC_POSTHOG_HOST: "https://eu.i.posthog.com",
    }),
    {
      scriptSrc: ["https://eu-assets.i.posthog.com"],
      connectSrc: [
        "https://eu.i.posthog.com",
        "https://eu-assets.i.posthog.com",
      ],
    }
  )
})

test("a managed proxy origin is allowed for scripts and connections", () => {
  const env = {
    NEXT_PUBLIC_POSTHOG_KEY: "phc_test",
    NEXT_PUBLIC_POSTHOG_HOST: "https://t.scorci.cloud",
  }
  assert.deepEqual(readPostHogClientConfig(env), {
    enabled: true,
    key: "phc_test",
    apiHost: "https://t.scorci.cloud",
    uiHost: "https://us.posthog.com",
  })
  assert.deepEqual(posthogCspSources(env), {
    scriptSrc: ["https://t.scorci.cloud"],
    connectSrc: ["https://t.scorci.cloud"],
  })
  const headers = securityHeaders(
    { ...env, BETTER_AUTH_URL: "https://scorci.example" },
    "production"
  )
  const csp =
    headers.find((header) => header.key === "Content-Security-Policy")?.value ??
    ""
  assert.match(csp, /script-src[^;]*https:\/\/t\.scorci\.com/)
  assert.match(csp, /connect-src[^;]*https:\/\/t\.scorci\.com/)
  assert.doesNotMatch(csp, /us-assets\.i\.posthog\.com/)
})

test("an explicit UI host overrides the region default and a bad one is ignored", () => {
  assert.deepEqual(
    readPostHogClientConfig({
      NEXT_PUBLIC_POSTHOG_KEY: "phc_test",
      NEXT_PUBLIC_POSTHOG_UI_HOST: "https://eu.posthog.com/project/1",
    }),
    {
      enabled: true,
      key: "phc_test",
      apiHost: "https://us.i.posthog.com",
      uiHost: "https://eu.posthog.com",
    }
  )
  assert.deepEqual(
    readPostHogClientConfig({
      NEXT_PUBLIC_POSTHOG_KEY: "phc_test",
      NEXT_PUBLIC_POSTHOG_UI_HOST: "not a url",
    }),
    {
      enabled: true,
      key: "phc_test",
      apiHost: "https://us.i.posthog.com",
      uiHost: "https://us.posthog.com",
    }
  )
})

test("a custom ingest origin is the only PostHog script and connect host", () => {
  assert.deepEqual(
    posthogCspSources({
      NEXT_PUBLIC_POSTHOG_KEY: "phc_test",
      NEXT_PUBLIC_POSTHOG_HOST: "https://hog.example.com/ingest/",
    }),
    {
      scriptSrc: ["https://hog.example.com"],
      connectSrc: ["https://hog.example.com"],
    }
  )
  assert.deepEqual(
    readPostHogClientConfig({
      NEXT_PUBLIC_POSTHOG_KEY: "phc_test",
      NEXT_PUBLIC_POSTHOG_HOST: "not a url",
    }),
    { enabled: false }
  )
})

test("microsandboxFrameSources allows a direct host and skips loopback", () => {
  assert.deepEqual(microsandboxFrameSources("desktop.internal"), [
    "http://desktop.internal:*",
    "https://desktop.internal:*",
  ])
  assert.deepEqual(microsandboxFrameSources("127.0.0.1"), [])
  assert.deepEqual(microsandboxFrameSources("localhost"), [])
  assert.deepEqual(microsandboxFrameSources("  "), [])
  assert.deepEqual(microsandboxFrameSources("http://evil"), [])
})

test("production CSP frames the microsandbox VNC host", () => {
  const policy = contentSecurityPolicy({
    dev: false,
    httpsSite: true,
    origin: "https://scorci.example",
    extraFrameSrc: microsandboxFrameSources("desktop.internal"),
  })
  assert.match(policy, /frame-src[^;]*https:\/\/desktop\.internal:\*/)
  const headers = securityHeaders(
    {
      BETTER_AUTH_URL: "https://scorci.example",
      MICROSANDBOX_VNC_HOST: "desktop.internal",
    },
    "production"
  )
  const csp = headers.find((header) => header.key === "Content-Security-Policy")
  assert.match(csp?.value ?? "", /https:\/\/desktop\.internal:\*/)
})

test("loopback VNC host does not widen production frame-src", () => {
  const headers = securityHeaders(
    {
      BETTER_AUTH_URL: "https://scorci.example",
      MICROSANDBOX_VNC_HOST: "127.0.0.1",
    },
    "production"
  )
  const csp = headers.find((header) => header.key === "Content-Security-Policy")
  assert.doesNotMatch(csp?.value ?? "", /127\.0\.0\.1/)
})

test("the proxied noVNC document can be framed by this origin", () => {
  const policy = vncDocumentContentSecurityPolicy(
    "https://nightly.scorci.cloud"
  )
  assert.match(policy, /frame-ancestors 'self'/)
  assert.match(
    policy,
    /connect-src 'self' wss:\/\/nightly\.scorci\.com(?:;|$)/
  )
  assert.match(
    policy,
    /script-src 'self' 'sha256-\/9PPJp0RDtPobChVxkPiMU\+aOqJaic\/KxxORSdYVFHE='(?:;|$)/
  )
  assert.doesNotMatch(policy, /script-src[^;]*unsafe-inline/)
  assert.match(policy, /style-src 'self'(?:;|$)/)
  assert.doesNotMatch(policy, /style-src[^;]*unsafe-inline/)
  assert.match(policy, /img-src 'self' blob: data:(?:;|$)/)
  assert.match(policy, /font-src 'self'(?:;|$)/)
  assert.match(policy, /default-src 'self'(?:;|$)/)
  assert.doesNotMatch(policy, /frame-ancestors 'none'/)
})

test("an http noVNC page allows ws on that host only", () => {
  const policy = vncDocumentContentSecurityPolicy("http://127.0.0.1:3000")
  assert.match(policy, /connect-src 'self' ws:\/\/127\.0\.0\.1:3000(?:;|$)/)
  assert.doesNotMatch(policy, /wss:/)
})

test("the app CSP stays strict and does not carry the noVNC script hash", () => {
  const policy = contentSecurityPolicy({
    dev: false,
    httpsSite: true,
    origin: "https://nightly.scorci.cloud",
  })
  assert.match(policy, /script-src 'self' 'unsafe-inline'/)
  assert.match(policy, /connect-src 'self' https:\/\/nightly\.scorci\.com/)
  assert.match(policy, /frame-ancestors 'none'/)
  assert.doesNotMatch(policy, /sha256-/)
  assert.doesNotMatch(policy, /wss:/)
  assert.doesNotMatch(policy, /posthog/)
})

test("PostHog hosts join the app CSP only when the key is set", () => {
  const off = securityHeaders(
    { BETTER_AUTH_URL: "https://scorci.example" },
    "production"
  )
  const offCsp = off.find((header) => header.key === "Content-Security-Policy")
  assert.doesNotMatch(offCsp?.value ?? "", /posthog/)

  const on = securityHeaders(
    {
      BETTER_AUTH_URL: "https://scorci.example",
      NEXT_PUBLIC_POSTHOG_KEY: "phc_test",
      NEXT_PUBLIC_POSTHOG_HOST: "https://eu.i.posthog.com",
    },
    "production"
  )
  const onCsp = on.find((header) => header.key === "Content-Security-Policy")
  assert.match(
    onCsp?.value ?? "",
    /script-src 'self' 'unsafe-inline' https:\/\/eu-assets\.i\.posthog\.com/
  )
  assert.match(
    onCsp?.value ?? "",
    /connect-src 'self' https:\/\/scorci\.example https:\/\/eu\.i\.posthog\.com https:\/\/eu-assets\.i\.posthog\.com/
  )
})

test("the noVNC document CSP never includes PostHog hosts", () => {
  const policy = vncDocumentContentSecurityPolicy(
    "https://nightly.scorci.cloud"
  )
  assert.doesNotMatch(policy, /posthog/)
})
