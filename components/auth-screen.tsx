"use client"

import { HydrationBoundary, type DehydratedState } from "@tanstack/react-query"
import Link from "next/link"

import { Auth } from "@/components/auth/auth"
import { Organization } from "@/components/auth/organization/organization"
import { OrganizationSwitcher } from "@/components/auth/organization/organization-switcher"
import { Settings } from "@/components/auth/settings/settings"
import { KsMark } from "@/components/scorci/home"
import { Mosaic } from "@/components/scorci/mosaic"
import { BAY } from "@/components/scorci/scenes"
import { ProductHeader } from "@/components/product-header"

function WorkspaceNavHeader({
  section,
  width,
  hideSettings = false,
}: {
  section: string
  width: string
  hideSettings?: boolean
}) {
  return (
    <ProductHeader
      className={width}
      meta={
        <span className="hidden truncate text-[13px] text-[var(--fg-muted)] sm:inline">
          {section}
        </span>
      }
    >
      <OrganizationSwitcher compact hideSettings={hideSettings} />
      <Link href="/desktop" className="pill pill-sm pill-solid">
        Open desktop
      </Link>
    </ProductHeader>
  )
}

const TITLES: Record<string, { title: string; line: string }> = {
  "sign-in": { title: "Sign in", line: "Pick up where your agent left off." },
  "sign-up": {
    title: "Create your account",
    line: "Free to start. One desktop, kept between runs.",
  },
  "forgot-password": {
    title: "Reset your password",
    line: "We will email you a link to choose a new one.",
  },
  "reset-password": {
    title: "Choose a new password",
    line: "Use at least eight characters.",
  },
}

export function AuthScreen({
  path,
  fontClass,
}: {
  path: string
  fontClass: string
}) {
  const copy = TITLES[path]

  return (
    <div className={`ks-home ks-auth ${fontClass}`}>
      <header className="ks-auth-top">
        <Link href="/" className="ks-brand" aria-label="Scorci home">
          <KsMark />
          <span>
            <b>scorci</b>
          </span>
        </Link>
        <Link href="/demo" className="ks-link">
          Watch the demo
        </Link>
      </header>
      <main className="ks-auth-main">
        <section className="ks-auth-art" aria-hidden>
          <Mosaic
            scene={BAY}
            className="ks-auth-mosaic"
            focusX={0.56}
            focusY={0.5}
          />
        </section>
        <section className="ks-auth-side">
          <div className="ks-auth-form">
            {copy ? (
              <div className="ks-auth-head">
                <h1 className="ks-display">{copy.title}</h1>
                <p>{copy.line}</p>
              </div>
            ) : null}
            <div className={`pa-card ks-auth-card${copy ? " has-head" : ""}`}>
              <Auth path={path} socialPosition="top" />
            </div>
            <p className="ks-auth-legal">
              By continuing you accept the{" "}
              <Link href="/legal/terms">Terms</Link> and{" "}
              <Link href="/legal/privacy">Privacy policy</Link>.
            </p>
          </div>
        </section>
      </main>
    </div>
  )
}

export function SettingsScreen({
  path,
  state,
  openMenu = false,
}: {
  path: string
  state: DehydratedState
  openMenu?: boolean
}) {
  return (
    <HydrationBoundary state={state}>
      <div className="ps">
        <WorkspaceNavHeader section="Settings" width="max-w-6xl" hideSettings />
        <main className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6">
          <Settings path={path} openMenu={openMenu} />
        </main>
      </div>
    </HydrationBoundary>
  )
}

export function OrganizationScreen({
  path,
  state,
}: {
  path: string
  state: DehydratedState
}) {
  return (
    <HydrationBoundary state={state}>
      <div className="ps">
        <WorkspaceNavHeader section="Organization" width="max-w-6xl" />
        <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
          <Organization path={path} />
        </main>
      </div>
    </HydrationBoundary>
  )
}
