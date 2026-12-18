"use client"

import Link from "next/link"
import { useEffect, useState } from "react"

import { KsMark } from "@/components/scorci/home"
import { X_HANDLE } from "@/lib/official-links"

const LINKS = [
  { href: "/#features", label: "Features" },
  { href: "/#connect", label: "Connect" },
  { href: "/#plans", label: "Plans" },
  { href: "/docs", label: "Docs" },
  { href: "/demo", label: "Demo" },
]

/** The Scorci nav for pages other than the landing: same look, links back into the landing's sections. */
export function KsNav({ current }: { current?: string }) {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8)
    on()
    window.addEventListener("scroll", on, { passive: true })
    return () => window.removeEventListener("scroll", on)
  }, [])
  return (
    <header className={`ks-nav ks-nav-page ${scrolled ? "is-scrolled" : ""}`}>
      <Link href="/" className="ks-brand" aria-label="Scorci home">
        <KsMark />
        <span>
          <b>scorci</b>
        </span>
      </Link>
      <nav aria-label="Main">
        {LINKS.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            aria-current={n.href === current ? "page" : undefined}
          >
            {n.label}
          </Link>
        ))}
      </nav>
      <div className="ks-nav-end">
        <KsXLink />
        <Link href="/auth/sign-up" className="ks-pill ks-pill-soft">
          Start free
        </Link>
      </div>
    </header>
  )
}

export function KsFootLine() {
  return (
    <footer className="ks-footline">
      <Link href="/" className="ks-brand" aria-label="Scorci home">
        <KsMark />
        <span>
          <b>scorci</b>
        </span>
      </Link>
      <nav aria-label="Footer">
        <Link href="/docs">Docs</Link>
        <Link href="/links">Official links</Link>
        {X_HANDLE ? (
          <a
            href={`https://x.com/${X_HANDLE}`}
            target="_blank"
            rel="noreferrer"
          >
            X @{X_HANDLE}
          </a>
        ) : null}
        <Link href="/legal/privacy">Privacy</Link>
        <Link href="/legal/terms">Terms</Link>
      </nav>
    </footer>
  )
}

/** The official X account, as a quiet icon link next to the main button. */
export function KsXLink() {
  if (!X_HANDLE) return null
  return (
    <a
      href={`https://x.com/${X_HANDLE}`}
      target="_blank"
      rel="noreferrer"
      className="ks-x"
      aria-label={`Scorci on X, @${X_HANDLE}`}
      title={`@${X_HANDLE}`}
    >
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3l-4.9-6.4L6.4 22H3.3l7.3-8.3L1 2h6.4l4.4 5.9L18.9 2zm-1.1 18h1.7L6.3 3.9H4.5L17.8 20z" />
      </svg>
    </a>
  )
}
