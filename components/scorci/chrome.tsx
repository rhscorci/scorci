"use client"

import Link from "next/link"
import { useEffect, useState } from "react"

import { KsMark } from "@/components/scorci/home"
import {
  GITHUB_REPO_URL,
  NPM_PACKAGE_URL,
  X_HANDLE,
} from "@/lib/official-links"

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
        <KsGitHubLink />
        <KsNpmLink />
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

/** The public source repository, as a quiet icon link beside the X link. */
export function KsGitHubLink() {
  if (!GITHUB_REPO_URL) return null
  return (
    <a
      href={GITHUB_REPO_URL}
      target="_blank"
      rel="noreferrer"
      className="ks-x"
      aria-label="Scorci source code on GitHub"
      title="GitHub"
    >
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
      </svg>
    </a>
  )
}

/** The CLI on npm, as a quiet icon link beside GitHub. */
export function KsNpmLink() {
  if (!NPM_PACKAGE_URL) return null
  return (
    <a
      href={NPM_PACKAGE_URL}
      target="_blank"
      rel="noreferrer"
      className="ks-x"
      aria-label="scorci-cli on npm"
      title="npm"
    >
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M1.763 0C.786 0 0 .786 0 1.763v20.474C0 23.214.786 24 1.763 24h20.474c.977 0 1.763-.786 1.763-1.763V1.763C24 .786 23.214 0 22.237 0zM5.13 5.323l13.837.019-.009 13.836h-3.464l.01-10.382h-3.456L12.04 19.17H5.113z" />
      </svg>
    </a>
  )
}
