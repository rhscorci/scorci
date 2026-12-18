import { LegalDoc } from "@/components/marketing/legal-doc"
import { pageMetadata } from "@/lib/site"

export const metadata = pageMetadata({
  title: "privacy",
  description:
    "How Scorci collects, isolates, stores, and protects account data, persistent cloud desktops, and audit logs.",
  path: "/legal/privacy",
})

export default function PrivacyPage() {
  return (
    <LegalDoc
      activeTab="privacy"
      filename="privacy.md"
      title="Privacy policy"
      subtitle="How Scorci handles your account details, isolated desktop state and session audit logs."
      lastUpdated="Dec 1, 2026"
    >
      <section>
        <h2>1. Information we collect</h2>
        <p>
          When you sign up for Scorci, we collect only the information needed to
          operate your account and provision your dedicated cloud desktop:
        </p>
        <ul>
          <li>
            <strong>Account &amp; authentication data:</strong> the display
            name, email, and identifiers on the X profile you use to sign in,
            stored by Better Auth. Email and password sign-up is not offered.
          </li>
          <li>
            <strong>Billing metadata:</strong> subscription status, plan tier,
            seat count, and Stripe customer/subscription IDs. Full payment card
            numbers are handled directly by Stripe and are never stored on
            Scorci servers.
          </li>
          <li>
            <strong>Workspace &amp; operational telemetry:</strong> desktop
            lifecycle state (running, paused, snapshot IDs), daily MCP tool-call
            counts, and session audit records.
          </li>
        </ul>
      </section>

      <section>
        <h2>2. Isolated cloud desktops &amp; VNC streaming</h2>
        <p>
          Each user&apos;s cloud desktop runs inside a dedicated,
          hardware-isolated microVM with its own persistent{" "}
          <code className="font-mono text-xs text-[var(--fg-ink)]">/home</code>{" "}
          directory, Chromium profile, cookies, and saved checkpoints.
        </p>
        <p className="mt-2.5">
          Live browser VNC streams (`DISPLAY=:99`) are proxied over an
          authenticated connection solely so you (or authorized members of your
          Team workspace) can observe and take over control. Scorci does not
          sell, share, or use your private desktop files, browser sessions, or
          VNC frames to train third-party AI models.
        </p>
      </section>

      <section>
        <h2>3. Audit trail retention</h2>
        <p>
          Chronological MCP tool-call and human-takeover audit records are
          retained according to your active plan:
        </p>
        <ul>
          <li>
            <strong>Free:</strong> 7-day session audit trail retention.
          </li>
          <li>
            <strong>Personal:</strong> 30-day session audit trail retention.
          </li>
          <li>
            <strong>Team:</strong> 90-day session audit trail retention.
          </li>
        </ul>
      </section>

      <section>
        <h2>4. Third-party subprocessors</h2>
        <p>
          We rely on vetted infrastructure and service providers strictly to
          deliver the product, including Stripe for billing,
          cloud/virtualization infrastructure for hosting isolated desktops, and
          any OAuth provider you explicitly authorize (such as X / Twitter).
        </p>
      </section>

      <section>
        <h2>5. Deletion, export &amp; your rights</h2>
        <p>
          You can pause or delete desktop snapshots and clear workspace state
          from your account controls. To request full account deletion or a copy
          of your personal data, email{" "}
          <a href="/links">the contact on our official links page</a>.
        </p>
      </section>
    </LegalDoc>
  )
}
