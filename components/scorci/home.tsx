"use client"

import Link from "next/link"

import { ContractAddressChip } from "@/components/marketing/contract-address-chip"
import { useEffect, useState } from "react"
import {
  siClaude,
  siCursor,
  siGithubcopilot,
  siGooglegemini,
  siWindsurf,
} from "simple-icons"

import {
  ClientStrip,
  ConnectReel,
  type StripApp,
} from "@/components/scorci/demos"
import { Mosaic } from "@/components/scorci/mosaic"
import { ATHENA, BAY } from "@/components/scorci/scenes"
import { KsXLink, KsGitHubLink, KsNpmLink } from "@/components/scorci/chrome"
import { X_HANDLE } from "@/lib/official-links"
import { FeatureStage } from "@/components/scorci/stage"

// The hero: a temple terrace over the bay, cypresses on the left.

// Mid-page: Athena's bust above the same sea, palm fronds overhead, a cypress on the right.

/** The mark: a marble head cut in white on a black disc, a classical face seen through a round window. */
export function KsMark({
  size = 34,
  className,
}: {
  size?: number
  className?: string
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/mark.svg"
      width={size}
      height={size}
      alt=""
      aria-hidden
      className={className ? `ks-mark ${className}` : "ks-mark"}
    />
  )
}

const CLIENTS: StripApp[] = [
  { name: "Claude Code", id: "claude-code", icon: siClaude.path },
  { name: "Codex", id: "codex" },
  { name: "Cursor", id: "cursor", icon: siCursor.path },
  { name: "Gemini CLI", id: "gemini", icon: siGooglegemini.path },
  { name: "ChatGPT", id: "chatgpt" },
  { name: "VS Code", id: "copilot", icon: siGithubcopilot.path },
  { name: "Windsurf", id: "windsurf", icon: siWindsurf.path },
  { name: "Grok", id: "grok" },
]

const NAV = [
  { href: "#features", label: "Features" },
  { href: "#connect", label: "Connect" },
  { href: "#plans", label: "Plans" },
  { href: "/docs", label: "Docs" },
  { href: "/demo", label: "Demo" },
]

type Plan = {
  calls: number | null
  snapshots: number
  workers: number
  replayDays: number
}

export function ScorciHome({
  mcp,
  plans,
  fontClass,
}: {
  mcp: string
  plans: { free: Plan; personal: Plan }
  fontClass: string
}) {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8)
    on()
    window.addEventListener("scroll", on, { passive: true })
    return () => window.removeEventListener("scroll", on)
  }, [])
  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>("[data-reveal]")
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            e.target.classList.add("in")
            io.unobserve(e.target)
          }
      },
      { rootMargin: "0px 0px -12% 0px" }
    )
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])

  const fmt = (n: number | null) =>
    n === null ? "No cap" : n.toLocaleString("en-US")

  return (
    <div className={`ks-home ${fontClass}`}>
      <header className={`ks-nav ${scrolled ? "is-scrolled" : ""}`}>
        <Link href="/" className="ks-brand" aria-label="Scorci home">
          <KsMark />
          <span>
            <b>scorci</b>
          </span>
        </Link>
        <nav aria-label="Main">
          {NAV.map((n) => (
            <a key={n.href} href={n.href}>
              {n.label}
            </a>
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

      <section className="ks-hero" aria-labelledby="ks-title">
        <Mosaic scene={BAY} height="clamp(300px, 58vh, 560px)" focusY={0.5} />
        <div className="ks-hero-row">
          <h1 id="ks-title" className="ks-display">
            <span className="ks-line">
              <span>Watch your agent work.</span>
            </span>
            <span className="ks-line">
              <span>Steer it as it goes.</span>
            </span>
          </h1>
          <div className="ks-hero-side">
            <p>
              A cloud desktop for your AI agent. Watch it live, send it notes
              mid-task, replay every step, and fork it to run jobs side by side.
            </p>
            <div className="ks-cta">
              <Link href="/auth/sign-up" className="ks-pill ks-pill-dark">
                Start free
              </Link>
              <Link href="/demo" className="ks-pill ks-pill-soft">
                Watch the demo
              </Link>
            </div>
            <ContractAddressChip hideEmpty className="ks-hero-ca" />
          </div>
        </div>
      </section>

      <ClientStrip apps={CLIENTS} />

      <section
        id="features"
        className="ks-section"
        aria-labelledby="ks-features"
      >
        <div className="ks-section-head" data-reveal>
          <h2 id="ks-features" className="ks-display ks-h2">
            Three things your agent
            <br />
            could not do before
          </h2>
          <p>
            Every Scorci desktop keeps its files and sign-ins between runs. On
            top of that, you stay in the loop while it works, keep a record of
            what it did, and split big jobs across copies.
          </p>
        </div>
        <FeatureStage art={BAY} />
      </section>

      <section className="ks-band" aria-label="Athena above the bay">
        <Mosaic
          scene={ATHENA}
          className="ks-band-art"
          focusX={0.34}
          focusY={0.5}
        />
      </section>

      <section id="connect" className="ks-section" aria-labelledby="ks-connect">
        <div className="ks-section-head" data-reveal>
          <h2 id="ks-connect" className="ks-display ks-h2">
            Connect in a minute
          </h2>
          <p>
            Scorci speaks MCP, so any app on the strip above can use it. One
            address, one approval.
          </p>
        </div>
        <ConnectReel mcp={mcp} />
      </section>

      <section
        id="plans"
        className="ks-section ks-plans-wrap"
        aria-labelledby="ks-plans"
      >
        <div className="ks-plans-intro" data-reveal>
          <h2 id="ks-plans" className="ks-display ks-h2">
            Plans
          </h2>
          <p>
            Start free with one desktop. Hold 10,000,000 $SCRC in a linked
            wallet and your account moves to Personal for as long as you hold
            it.
          </p>
          <p className="ks-plans-both">
            Both plans include a 2 vCPU, 2 GB cloud desktop that keeps its files
            and sign-ins between runs, Steer notes, and a report for every run.
          </p>
        </div>
        <div className="ks-plans-cards">
          <article className="ks-plan" data-reveal>
            <Mosaic scene={BAY} className="ks-plan-art" focusY={0.6} mono />
            <div className="ks-plan-body">
              <h3 className="ks-display">Free</h3>
              <p className="ks-plan-for">For trying it on a real task.</p>
              <div className="ks-plan-figure">
                <span className="ks-display">{fmt(plans.free.calls)}</span>
                <span>tool calls a day</span>
              </div>
              <dl>
                <div>
                  <dt>Replays kept</dt>
                  <dd>{plans.free.replayDays} days</dd>
                </div>
                <div>
                  <dt>Checkpoints</dt>
                  <dd>{plans.free.snapshots}</dd>
                </div>
                <div>
                  <dt>Parallel workers</dt>
                  <dd>
                    {plans.free.workers ? plans.free.workers : "One desktop"}
                  </dd>
                </div>
              </dl>
              <Link
                href="/auth/sign-up"
                className="ks-pill ks-pill-soft ks-plan-cta"
              >
                Start free
              </Link>
              <p className="ks-plan-how">
                Sign up in a minute. Nothing to pay.
              </p>
            </div>
          </article>
          <article className="ks-plan ks-plan-held" data-reveal>
            <Mosaic scene={BAY} className="ks-plan-art" focusY={0.6} />
            <div className="ks-plan-body">
              <h3 className="ks-display">Personal</h3>
              <p className="ks-plan-for">For agents that work every day.</p>
              <div className="ks-plan-figure">
                <span className="ks-display">
                  {plans.personal.calls === null
                    ? "No limit"
                    : fmt(plans.personal.calls)}
                </span>
                <span>
                  {plans.personal.calls === null
                    ? "on tool calls"
                    : "tool calls a day"}
                </span>
              </div>
              <dl>
                <div>
                  <dt>Replays kept</dt>
                  <dd>{plans.personal.replayDays} days</dd>
                </div>
                <div>
                  <dt>Checkpoints</dt>
                  <dd>{plans.personal.snapshots}</dd>
                </div>
                <div>
                  <dt>Parallel workers</dt>
                  <dd>Up to {plans.personal.workers}</dd>
                </div>
              </dl>
              <Link
                href="/settings/account"
                className="ks-pill ks-pill-dark ks-plan-cta"
              >
                Link a wallet
              </Link>
              <p className="ks-plan-how">
                Hold 10M $SCRC. One signature, no fee.
              </p>
            </div>
          </article>
        </div>
      </section>

      <footer className="ks-foot">
        <div className="ks-foot-top" data-reveal>
          <p className="ks-display ks-h2">
            Give your agent a desktop
            <br />
            you can see into.
          </p>
          <Link href="/auth/sign-up" className="ks-pill ks-pill-dark">
            Start free
          </Link>
        </div>
        <div className="ks-foot-cols">
          <div>
            <h4>Product</h4>
            <a href="#features">Features</a>
            <Link href="/demo">Live demo</Link>
            <a href="#plans">Plans</a>
          </div>
          <div>
            <h4>For agents</h4>
            <Link href="/docs">Connect a client</Link>
            <a href="/llms.txt">llms.txt</a>
            <a href="/docs.md">docs.md</a>
          </div>
          <div>
            <h4>Follow</h4>
            {X_HANDLE ? (
              <a
                href={`https://x.com/${X_HANDLE}`}
                target="_blank"
                rel="noreferrer"
              >
                X @{X_HANDLE}
              </a>
            ) : null}
            <Link href="/links">Official links</Link>
          </div>
          <div>
            <h4>Legal</h4>
            <Link href="/legal/privacy">Privacy</Link>
            <Link href="/legal/terms">Terms</Link>
            <Link href="/legal/disclaimer">Disclaimer</Link>
          </div>
          <div className="ks-foot-brand">
            <span className="ks-brand">
              <KsMark />
              <span>
                <b>scorci</b>
              </span>
            </span>
            <p>
              Scorci is the painters&rsquo; word for a glimpse of the sea framed
              between columns. Here it frames your agent&rsquo;s desktop.
            </p>
          </div>
        </div>
      </footer>
    </div>
  )
}
