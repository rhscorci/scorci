"use client"
// The frame every inner page shares with the landing: the porcelain nav capsule, the safety notice and the
// footer. Docs, live demo, links, legal and the auth views use it; the landing has its own scroll-driven nav.
import { X } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useState } from "react"

import { Monogram } from "@/components/scorci-ui/cx/Monogram"
import { authClient } from "@/lib/auth-client"
import {
  ANNOUNCEMENT_DISMISS_ATTR,
  ANNOUNCEMENT_STORAGE_KEY,
} from "@/lib/announcement"
import { BRAND } from "@/lib/brand"
import { CONNECT_LINKS } from "@/lib/official-links"

const LINKS = [
  { href: "/demo", label: "Live demo" },
  { href: "/docs", label: "Docs" },
  { href: "/links", label: "Official links" },
] as const

/** Where "Start" goes: the desktop when signed in, sign-in first otherwise. */
export function useStart() {
  const { data } = authClient.useSession()
  const signedIn = Boolean(data?.user)
  return signedIn
    ? { href: "/desktop", label: "Open desktop", signedIn: true }
    : {
        href: "/auth/sign-in?redirectTo=%2Fdesktop",
        label: "Start",
        signedIn: false,
      }
}

export function SiteBrand() {
  return (
    <Link href="/" className="ps-brand" aria-label={`${BRAND.name}, home`}>
      <Monogram />
      {BRAND.name}
    </Link>
  )
}

/** `cta` false hides the Start button (on the sign-in page it would point at itself). */
export function SiteNav({
  cta = true,
  children,
}: {
  cta?: boolean
  children?: React.ReactNode
}) {
  const path = usePathname()
  const start = useStart()
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [path])
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    window.addEventListener("keydown", esc)
    return () => window.removeEventListener("keydown", esc)
  }, [open])

  const here = (href: string) =>
    path === href || path.startsWith(href + "/") ? "true" : undefined

  return (
    <header className="ps-nav">
      <div className="lg ps-nav-in" style={{ ["--r" as string]: "18px" }}>
        <SiteBrand />
        <nav className="ps-links" aria-label="Site">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="nav-link"
              aria-current={here(l.href)}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ps-end">
          {children}
          <button
            type="button"
            className="ps-menu-btn"
            aria-expanded={open}
            aria-controls="ps-drawer"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? "Close" : "Menu"}
          </button>
          {cta ? (
            <Link href={start.href} className="pill pill-sm pill-solid">
              {start.label}
            </Link>
          ) : null}
        </div>
      </div>
      {open ? (
        <nav
          id="ps-drawer"
          className="lg ps-drawer"
          style={{ ["--r" as string]: "22px" }}
          aria-label="Site"
        >
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={here(l.href)}>
              {l.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </header>
  )
}

/** The one standing warning: there is no airdrop and nobody DMs first. Dismissed once, it stays dismissed. */
export function SiteNotice() {
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    try {
      if (localStorage.getItem(ANNOUNCEMENT_STORAGE_KEY) === "1")
        setHidden(true)
    } catch {}
  }, [])
  if (hidden) return null
  const dismiss = () => {
    try {
      localStorage.setItem(ANNOUNCEMENT_STORAGE_KEY, "1")
    } catch {}
    document.documentElement.setAttribute(ANNOUNCEMENT_DISMISS_ATTR, "off")
    setHidden(true)
  }
  return (
    <div
      className="ps-notice"
      data-announcement-bar
      role="region"
      aria-label="Notice"
    >
      <p>
        There is no {BRAND.ticker} airdrop or eligibility checker, and we never
        DM first. <Link href="/links">Use official links only</Link>
      </p>
      <button type="button" onClick={dismiss} aria-label="Dismiss notice">
        <X className="size-3.5" aria-hidden />
      </button>
    </div>
  )
}

export function SiteFooter() {
  return (
    <footer className="ps-foot">
      <div className="ps-foot-top">
        <p className="ps-foot-statement">
          A desktop that stays.
          <span>Watched live, yours to steer.</span>
        </p>
        <nav className="ps-foot-links" aria-label="Footer">
          <Link href="/demo">Live demo</Link>
          <Link href="/docs">Docs</Link>
          <Link href="/desktop">Desktop</Link>
          <Link href="/links">Official links</Link>
          {CONNECT_LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              {...(l.external
                ? { target: "_blank", rel: "noopener noreferrer" }
                : {})}
            >
              {l.label}
            </a>
          ))}
          <Link href="/legal/terms">Terms</Link>
          <Link href="/legal/privacy">Privacy</Link>
          <Link href="/legal/disclaimer">Disclaimer</Link>
        </nav>
      </div>
      <div className="ps-foot-base">
        <p>
          Named for scorci, the Latin word for window: one opening onto
          everything your agent does.
        </p>
        <p>
          © {new Date().getFullYear()} {BRAND.name} · {BRAND.ticker} on{" "}
          {BRAND.chain}
        </p>
      </div>
    </footer>
  )
}
