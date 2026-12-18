import { AtSign, Code2, Link2, Package } from "lucide-react"

import { ContractAddressChip } from "@/components/marketing/contract-address-chip"
import { BRAND } from "@/lib/brand"
import {
  CONTACT_EMAIL,
  GITHUB_REPO_URL,
  NPM_PACKAGE_URL,
  X_HANDLE,
} from "@/lib/official-links"
import { pageMetadata } from "@/lib/site"

export const metadata = pageMetadata({
  title: "Official links",
  description: `Official ${BRAND.name} accounts, the ${BRAND.chain} contract and contact. Any other link, airdrop, eligibility checker or direct message is fake.`,
  path: "/links",
})

const RULES = [
  {
    title: "No airdrops, ever",
    body: `There is no ${BRAND.ticker} airdrop, claim page or eligibility checker. Anyone offering one is not us.`,
  },
  {
    title: "We never DM first",
    body: "Support never starts a private conversation, and never asks for a seed phrase or a wallet signature.",
  },
  {
    title: "If it is not here, it is not ours",
    body: "New accounts and the contract are posted on this page before anywhere else.",
  },
] as const

export default function LinksPage() {
  const rows = [
    {
      icon: AtSign,
      label: "X",
      value: X_HANDLE ? `@${X_HANDLE}` : "",
      href: X_HANDLE ? `https://x.com/${X_HANDLE}` : "",
    },
    {
      icon: Code2,
      label: "GitHub",
      value: GITHUB_REPO_URL.replace(/^https:\/\//, ""),
      href: GITHUB_REPO_URL,
    },
    {
      icon: Package,
      label: "npm",
      value: NPM_PACKAGE_URL ? "npx scorci-cli" : "",
      href: NPM_PACKAGE_URL,
    },
    {
      icon: Link2,
      label: "Email",
      value: CONTACT_EMAIL,
      href: CONTACT_EMAIL ? `mailto:${CONTACT_EMAIL}` : "",
    },
  ]

  return (
    <section className="pp-page" aria-label="Official links">
      <div className="pp-links">
        <div>
          <h1 className="pp-h1">Official links</h1>
          <p className="pp-lede">
            The only {BRAND.name} accounts, contract and inbox. Check a link
            here before you trust it.
          </p>
        </div>

        <div className="pp-sheet lg" style={{ ["--r" as string]: "26px" }}>
          <div className="pp-sheet-head">
            <h2 className="pp-h2">The register</h2>
            <p className="pp-small">Posted here before anywhere else</p>
          </div>
          <dl className="pp-links-rows">
            {rows.map((r) => (
              <div key={r.label} className="pp-links-row">
                <dt>
                  <r.icon aria-hidden="true" />
                  {r.label}
                </dt>
                <dd>
                  {r.value ? (
                    <a
                      href={r.href}
                      {...(r.href.startsWith("http")
                        ? { target: "_blank", rel: "noopener noreferrer" }
                        : {})}
                      className="pp-link"
                    >
                      {r.value}
                    </a>
                  ) : (
                    <span className="pp-links-soon">Announced here first</span>
                  )}
                </dd>
              </div>
            ))}
            <div className="pp-links-row">
              <dt>
                <span>
                  {BRAND.ticker}
                  <small>{BRAND.chain}</small>
                </span>
              </dt>
              <dd>
                <ContractAddressChip full />
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <ol className="pp-notices" aria-label="Notices">
        {RULES.map((r) => (
          <li key={r.title} className="pp-notice">
            <h3>{r.title}</h3>
            <p>{r.body}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}
