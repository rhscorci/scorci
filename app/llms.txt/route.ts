import { renderLlmsTxt } from "@/lib/mcp-clients"
import { siteOrigin } from "@/lib/site"

export function GET() {
  return new Response(renderLlmsTxt(siteOrigin()), {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "cache-control": "public, max-age=300",
    },
  })
}
