import { LegalDoc } from "@/components/marketing/legal-doc"
import { pageMetadata } from "@/lib/site"

export const metadata = pageMetadata({
  title: "disclaimer",
  description:
    "Important disclaimers regarding AI agent autonomy, third-party websites, snapshot durability, and service availability.",
  path: "/legal/disclaimer",
})

export default function DisclaimerPage() {
  return (
    <LegalDoc
      activeTab="disclaimer"
      filename="disclaimer.md"
      title="Disclaimer"
      subtitle="What to keep in mind when autonomous AI agents drive a persistent cloud desktop."
      lastUpdated="Dec 1, 2026"
    >
      <section>
        <h2>1. AI agent autonomy &amp; human oversight</h2>
        <p>
          Scorci provides the isolated cloud desktop, MCP tool bridge, and live
          VNC human-takeover controls. However, any AI model or client you
          connect operates autonomously based on your prompts and permissions.
          You remain solely responsible for reviewing, supervising, and
          approving actions your agents take — including purchases, messages,
          code pushes, or account changes.
        </p>
      </section>

      <section>
        <h2>2. Third-party websites &amp; services</h2>
        <p>
          Using browser or GUI automation against third-party websites, SaaS
          applications, or APIs remains subject to those providers&apos; own
          terms of service and security policies. Scorci does not endorse or
          guarantee compatibility with any third-party platform, nor are we
          responsible for rate limits, account locks, or CAPTCHA challenges
          triggered by automated workflows.
        </p>
      </section>

      <section>
        <h2>3. Early-access software &amp; snapshot durability</h2>
        <p>
          Scorci is actively evolving. While desktops persist{" "}
          <code className="font-mono text-xs text-[var(--fg-ink)]">/home</code>{" "}
          storage and support instant checkpoint snapshots, you should maintain
          independent backups (such as Git repositories or external exports) for
          irreplaceable code, credentials, or critical files.
        </p>
      </section>

      <section>
        <h2>4. No warranty</h2>
        <p>
          Scorci is provided on an &ldquo;as is&rdquo; and &ldquo;as
          available&rdquo; basis without warranties of any kind, whether express
          or implied, including merchantability, fitness for a particular
          purpose, or uninterrupted uptime.
        </p>
      </section>

      <section>
        <h2>5. Questions</h2>
        <p>
          If you spot an issue or have questions about desktop isolation or
          safety controls, reach us at{" "}
          <a href="/links">the contact on our official links page</a>.
        </p>
      </section>
    </LegalDoc>
  )
}
