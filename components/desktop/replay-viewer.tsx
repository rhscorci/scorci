"use client"

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react"
import { useCallback, useEffect, useState } from "react"

export type ReplayFrame = {
  id: string
  step: number
  tool: string
  summary: string
  status: string
  hasImage: boolean
  createdAt: string
}

export type ReplayReport = {
  run: {
    id: string
    title: string | null
    steps: number
    startedAt: string
    endedAt: string | null
    shared: boolean
  }
  frames: ReplayFrame[]
  stats: {
    durationSeconds: number
    steps: number
    errors: number
    blocked: number
    humanTakeovers: number
    helpRequests: number
    steerNotes: number
    filesWritten: string[]
    pagesVisited: string[]
  }
}

function duration(s: number) {
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  return m < 60 ? `${m}m ${s % 60}s` : `${Math.floor(m / 60)}h ${m % 60}m`
}

function clock(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })
}

/**
 * Steps through a recorded run: the picture taken after each tool call,
 * with a scrubber, play, and arrow-key navigation.
 */
export function ReplayViewer({
  report,
  frameUrl,
}: {
  report: ReplayReport
  frameUrl: (frameId: string) => string
}) {
  const frames = report.frames
  const [i, setI] = useState(Math.max(0, frames.length - 1))
  const [playing, setPlaying] = useState(false)
  const f = frames[i]

  const go = useCallback(
    (d: number) => setI((x) => Math.min(frames.length - 1, Math.max(0, x + d))),
    [frames.length]
  )

  useEffect(() => {
    if (!playing) return
    if (i >= frames.length - 1) {
      setPlaying(false)
      return
    }
    const t = window.setTimeout(() => go(1), 1400)
    return () => window.clearTimeout(t)
  }, [playing, i, frames.length, go])

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement && e.target.type !== "range")
        return
      if (e.key === "ArrowLeft") go(-1)
      if (e.key === "ArrowRight") go(1)
    }
    window.addEventListener("keydown", k)
    return () => window.removeEventListener("keydown", k)
  }, [go])

  // Warm the next picture so scrubbing feels instant.
  useEffect(() => {
    const n = frames[i + 1]
    if (n?.hasImage) new Image().src = frameUrl(n.id)
  }, [i, frames, frameUrl])

  if (!f) {
    return (
      <p className="rp-empty">
        This run has no recorded steps yet. Steps appear here as your agent
        works.
      </p>
    )
  }

  const s = report.stats
  return (
    <div className="rp">
      <div className="rp-screen">
        {f.hasImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={f.id}
            src={frameUrl(f.id)}
            alt={`Step ${f.step}: ${f.summary}`}
          />
        ) : (
          <p>No picture for this step.</p>
        )}
      </div>

      <div className="rp-caption">
        <span className="rp-step">
          Step {f.step} of {frames.length}
        </span>
        <b>{f.tool.replace(/^desktop_/, "")}</b>
        <span className="rp-sum">{f.summary}</span>
        <span className={`rp-status is-${f.status}`}>{f.status}</span>
        <time dateTime={f.createdAt}>{clock(f.createdAt)}</time>
      </div>

      <div className="rp-controls">
        <button
          type="button"
          className="rp-btn"
          onClick={() => go(-1)}
          disabled={i === 0}
          aria-label="Previous step"
        >
          <ChevronLeft size={16} aria-hidden />
        </button>
        <button
          type="button"
          className="rp-btn rp-play"
          onClick={() => {
            if (i >= frames.length - 1) setI(0)
            setPlaying((p) => !p)
          }}
          aria-label={playing ? "Pause replay" : "Play replay"}
        >
          {playing ? (
            <Pause size={15} aria-hidden />
          ) : (
            <Play size={15} aria-hidden />
          )}
        </button>
        <button
          type="button"
          className="rp-btn"
          onClick={() => go(1)}
          disabled={i === frames.length - 1}
          aria-label="Next step"
        >
          <ChevronRight size={16} aria-hidden />
        </button>
        <div className="rp-track">
          <input
            type="range"
            min={0}
            max={frames.length - 1}
            value={i}
            onChange={(e) => {
              setPlaying(false)
              setI(Number(e.target.value))
            }}
            aria-label="Scrub through the run"
          />
          <div className="rp-ticks" aria-hidden>
            {frames.map((x, k) => (
              <i
                key={x.id}
                className={`${x.status !== "ok" ? "is-flag" : ""} ${k <= i ? "is-past" : ""}`}
              />
            ))}
          </div>
        </div>
      </div>

      <dl className="rp-stats">
        <div>
          <dt>Duration</dt>
          <dd>{duration(s.durationSeconds)}</dd>
        </div>
        <div>
          <dt>Steps</dt>
          <dd>{s.steps}</dd>
        </div>
        <div>
          <dt>Errors</dt>
          <dd>{s.errors}</dd>
        </div>
        <div>
          <dt>You stepped in</dt>
          <dd>
            {s.humanTakeovers + s.helpRequests + s.steerNotes > 0
              ? `${s.steerNotes} notes, ${s.helpRequests} hand-offs`
              : "Not needed"}
          </dd>
        </div>
        <div className="rp-wide">
          <dt>Sites</dt>
          <dd>{s.pagesVisited.length ? s.pagesVisited.join(", ") : "None"}</dd>
        </div>
      </dl>
    </div>
  )
}
