import { vncDocumentContentSecurityPolicy } from "@/lib/security-headers"

/**
 * noVNC ships ~70 small ES modules that are identical for every desktop on the
 * same template. Fetching each through the sandbox took 15-20s per viewer load
 * (and again on every watch/control switch), so static files are kept in memory
 * after the first fetch and the browser may reuse them for a day.
 */
const STATIC_ASSET = /\.(?:js|mjs|css|svg|png|ico|woff2?|ttf|oga|ogg|mp3)$/i
const STATIC_CACHE_MAX_BYTES = 8 * 1024 * 1024
const staticCache = new Map<string, { body: Uint8Array; type: string | null }>()
let staticCacheBytes = 0

function staticHeaders(origin: string, type: string | null) {
  const headers = new Headers()
  if (type) headers.set("content-type", type)
  headers.set("cache-control", "private, max-age=86400")
  headers.set("x-frame-options", "SAMEORIGIN")
  headers.set(
    "content-security-policy",
    vncDocumentContentSecurityPolicy(origin)
  )
  return headers
}

export async function proxyVncAsset(
  request: Request,
  target: number | { httpBase: string; headers: Record<string, string> },
  assetPath: string
): Promise<Response> {
  const incoming = new URL(request.url)
  const base =
    typeof target === "number" ? `http://127.0.0.1:${target}` : target.httpBase
  const upstream = new URL(`${base}/${assetPath}`)
  upstream.search = incoming.search
  const method = request.method === "HEAD" ? "HEAD" : "GET"
  const isStatic = STATIC_ASSET.test(assetPath) && !incoming.search

  if (isStatic) {
    const hit = staticCache.get(assetPath)
    if (hit) {
      return new Response(method === "HEAD" ? null : hit.body.slice(), {
        status: 200,
        headers: staticHeaders(incoming.origin, hit.type),
      })
    }
  }

  let upstreamResponse: Response
  try {
    upstreamResponse = await fetch(upstream, {
      method,
      redirect: "manual",
      headers: typeof target === "number" ? undefined : target.headers,
    })
  } catch {
    return Response.json(
      {
        code: "VNC_UPSTREAM_UNREACHABLE",
        message: "Desktop display is not reachable.",
      },
      { status: 502 }
    )
  }

  if (isStatic && method === "GET" && upstreamResponse.status === 200) {
    const body = new Uint8Array(await upstreamResponse.arrayBuffer())
    const type = upstreamResponse.headers.get("content-type")
    if (staticCacheBytes + body.byteLength <= STATIC_CACHE_MAX_BYTES) {
      staticCache.set(assetPath, { body, type })
      staticCacheBytes += body.byteLength
    }
    return new Response(body.slice(), {
      status: 200,
      headers: staticHeaders(incoming.origin, type),
    })
  }

  const headers = new Headers()
  const contentType = upstreamResponse.headers.get("content-type")
  if (contentType) headers.set("content-type", contentType)
  headers.set("cache-control", "private, no-store")
  headers.set("x-frame-options", "SAMEORIGIN")
  headers.set(
    "content-security-policy",
    vncDocumentContentSecurityPolicy(incoming.origin)
  )

  return new Response(method === "HEAD" ? null : upstreamResponse.body, {
    status: upstreamResponse.status,
    headers,
  })
}
