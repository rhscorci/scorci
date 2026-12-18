import { DocsPicker } from "@/components/scorci/docs-picker"
import { CopySnippet } from "@/components/marketing/copy-snippet"
import { mcpClientGuides } from "@/lib/mcp-clients"
import { mcpUrl, pageMetadata } from "@/lib/site"

export const metadata = pageMetadata({
  title: "Docs",
  description:
    "Connect Claude, Codex, ChatGPT, Gemini, Cursor, Grok, Hermes, VS Code or Windsurf to your Scorci desktop over OAuth.",
  path: "/docs",
})

export default function DocsPage() {
  const endpoint = mcpUrl()
  const guides = mcpClientGuides(endpoint)

  return (
    <section className="ks-docs" aria-label="Docs">
      <header className="ks-docs-head">
        <div>
          <h1 className="ks-display">Connect your agent</h1>
          <p>
            One address for every app. Pick yours, follow its two or three
            steps, and approve the sign-in once in your browser.
          </p>
        </div>
        <div className="ks-docs-addr">
          <CopySnippet filename="Your MCP address" code={endpoint} />
        </div>
      </header>
      <DocsPicker guides={guides} />
    </section>
  )
}
