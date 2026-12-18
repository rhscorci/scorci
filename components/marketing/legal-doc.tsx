import Link from "next/link"

export type LegalTab = "privacy" | "terms" | "disclaimer"

const TABS: readonly { id: LegalTab; label: string; href: string }[] = [
  { id: "privacy", label: "Privacy", href: "/legal/privacy" },
  { id: "terms", label: "Terms", href: "/legal/terms" },
  { id: "disclaimer", label: "Disclaimer", href: "/legal/disclaimer" },
]

export function LegalDoc({
  activeTab,
  title,
  subtitle,
  lastUpdated,
  children,
}: {
  activeTab: LegalTab
  filename?: string
  title: string
  subtitle: string
  lastUpdated: string
  children: React.ReactNode
}) {
  return (
    <section className="pp-page" aria-label={title}>
      <div className="pp-legal">
        <nav aria-label="Legal documents" className="pp-tabs">
          {TABS.map((tab) => (
            <Link
              key={tab.id}
              href={tab.href}
              aria-current={tab.id === activeTab ? "page" : undefined}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
        <header className="pp-legal-head">
          <h1 className="pp-h1">{title}</h1>
          <p className="pp-lede">{subtitle}</p>
          <p className="pp-legal-updated">Updated {lastUpdated}</p>
        </header>
        <div className="pp-legal-body">{children}</div>
      </div>
    </section>
  )
}
