import { renderDocsMarkdown } from "@/lib/mcp-clients"
import { mcpUrl } from "@/lib/site"

export function GET() {
  return new Response(renderDocsMarkdown(mcpUrl()), {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "cache-control": "public, max-age=300",
      link: '</llms.txt>; rel="describedby"',
    },
  })
}
