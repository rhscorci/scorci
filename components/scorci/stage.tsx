"use client"

import { useEffect, useRef, useState } from "react"

import { ForkDemo, ReplayDemo, SteerDemo } from "@/components/scorci/demos"
import { Mosaic, type Scene } from "@/components/scorci/mosaic"

const CHAPTERS = [
  {
    name: "Steer",
    title: "Talk to it mid-task",
    body: "Type a note while you watch. It reaches the agent with its very next step, and the agent answers in the same thread. No need to grab the mouse to change its mind.",
    window: "Steer · shop.example.com",
    Demo: SteerDemo,
  },
  {
    name: "Replay",
    title: "Every step, kept",
    body: "Each action is saved with a picture of the screen. Scrub back through a run, get a report of what changed, and share a replay link when someone asks what happened.",
    window: "Replay · run of 7 steps",
    Demo: ReplayDemo,
  },
  {
    name: "Fork",
    title: "One job, many desktops",
    body: "Copy the desktop, sign-ins and open tabs included, into workers that run at the same time. A fork is ready in about five seconds, and each copy stays separate.",
    window: "Fork · main and 3 workers",
    Demo: ForkDemo,
  },
] as const

/** how long each chapter plays before the next one takes the screen */
const HOLD_MS = 9000

/**
 * The three new abilities as one screen: chapters on the left play in turn like
 * reels, and the desktop on the right (the bay painting as wallpaper) shows the
 * one that is playing. A chapter change scans the new window in from the top.
 */
export function FeatureStage({ art }: { art: Scene }) {
  const [active, setActive] = useState(0)
  const [paused, setPaused] = useState(false)
  const [seen, setSeen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = root.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), {
      threshold: 0.35,
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const still =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  const playing = seen && !paused && !still

  useEffect(() => {
    if (!playing) return
    const t = window.setTimeout(
      () => setActive((a) => (a + 1) % CHAPTERS.length),
      HOLD_MS
    )
    return () => window.clearTimeout(t)
  }, [active, playing])

  const chapter = CHAPTERS[active]
  const Demo = chapter.Demo

  return (
    <div
      ref={root}
      className={`ks-stage${playing ? " is-playing" : ""}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="ks-chapters" role="tablist" aria-label="What Scorci adds">
        {CHAPTERS.map((c, i) => (
          <button
            key={c.name}
            type="button"
            role="tab"
            id={`ks-ch-${c.name}`}
            aria-selected={i === active}
            aria-controls="ks-stage-screen"
            className={`ks-chapter${i === active ? " is-on" : ""}`}
            onClick={() => setActive(i)}
          >
            <span className="ks-chapter-name">{c.name}</span>
            <span className="ks-chapter-title ks-display">{c.title}</span>
            <span className="ks-chapter-body">
              <span>{c.body}</span>
            </span>
            <span className="ks-chapter-reel" aria-hidden>
              <i
                key={`${active}-${i}`}
                style={{ animationDuration: `${HOLD_MS}ms` }}
              />
            </span>
          </button>
        ))}
      </div>

      <div
        className="ks-screen"
        id="ks-stage-screen"
        role="tabpanel"
        aria-labelledby={`ks-ch-${chapter.name}`}
      >
        <Mosaic
          scene={art}
          className="ks-screen-art"
          focusX={0.6}
          focusY={0.55}
        />
        <div className="ks-window" key={active}>
          <div className="ks-window-bar">
            <i />
            <i />
            <i />
            <span>{chapter.window}</span>
          </div>
          <div className="ks-window-body">
            <Demo />
          </div>
          <span className="ks-window-scan" aria-hidden />
        </div>
      </div>
    </div>
  )
}
