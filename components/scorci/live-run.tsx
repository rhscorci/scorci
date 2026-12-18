"use client"

import { useEffect, useRef, useState } from "react"

import { Mosaic } from "@/components/scorci/mosaic"
import { BAY } from "@/components/scorci/scenes"
import type { DemoRun } from "@/server/lib/demo"

// Same text on the server and in the browser (no locale formatting), so hydration matches.
const fmtTime = (iso?: string) =>
  iso ? `${iso.slice(0, 10)} at ${iso.slice(11, 16)} UTC` : ""

const SAY: Record<string, string> = {
  pending: "Waiting",
  running: "Running",
  ok: "Done",
  error: "Failed",
}

/** The live demo: one button runs a real desktop; the screen shows what it saw, the tape lists every step. */
export function LiveRun({ initial }: { initial: DemoRun | null }) {
  const [run, setRun] = useState<DemoRun | null>(initial)
  const [note, setNote] = useState("")
  const [starting, setStarting] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const poll = (id: string) => {
    timer.current = setTimeout(async () => {
      try {
        const r = await fetch(`/api/demo/run/${id}`, { cache: "no-store" })
        if (r.ok) {
          const next = (await r.json()) as DemoRun
          setRun(next)
          if (next.status === "running") return poll(id)
          return
        }
      } catch {}
      poll(id)
    }, 700)
  }

  useEffect(() => {
    if (initial?.status === "running") poll(initial.id)
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const start = async () => {
    setStarting(true)
    setNote("")
    try {
      const r = await fetch("/api/demo/run", { method: "POST" })
      const j = await r.json()
      if (r.ok) {
        setRun(j.run)
        if (j.joined)
          setNote("A run was already going. You are watching it live.")
        poll(j.run.id)
      } else {
        setNote(j.message || "The demo is busy. Try again in a moment.")
        if (j.last) setRun(j.last)
      }
    } catch {
      setNote("Couldn't reach the demo. Check your connection and try again.")
    } finally {
      setStarting(false)
    }
  }

  const running = run?.status === "running"
  const steps = run?.steps ?? []
  const done = steps.filter(
    (s) => s.status === "ok" || s.status === "error"
  ).length
  const total = steps.reduce((a, s) => a + (s.ms ?? 0), 0)
  const now = steps.find((s) => s.status === "running")

  const meta =
    note ||
    (run
      ? running
        ? `Live now${now ? `: ${now.label.toLowerCase()}` : ""}`
        : `${run.status === "done" ? "Last run" : "Last run stopped early"}, ${fmtTime(run.startedAt)}${run.runNumber ? `. Run ${run.runNumber} on this desktop.` : ""}`
      : "No run yet. Start the first one.")

  return (
    <div className="ks-run">
      <div className="ks-run-bar">
        <button
          type="button"
          className="ks-pill ks-pill-dark"
          onClick={start}
          disabled={starting || running}
        >
          {running ? "Running" : starting ? "Starting" : "Run it live"}
        </button>
        <p aria-live="polite">{meta}</p>
      </div>

      <div className="ks-run-grid">
        <div className="ks-run-screen">
          <Mosaic
            scene={BAY}
            className="ks-run-art"
            focusX={0.55}
            focusY={0.5}
          />
          <div className="ks-run-window">
            <div className="ks-run-window-bar">
              <span>Desktop</span>
              <span className={`ks-run-state${running ? " is-live" : ""}`}>
                <i />
                {running
                  ? "Live"
                  : run
                    ? "Paused, disk and memory kept"
                    : "Asleep"}
              </span>
            </div>
            <div className="ks-run-window-body">
              {run?.screenshot ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={run.screenshot}
                  alt="Screenshot the desktop took during this run: Chrome open on example.com"
                  width={1920}
                  height={1080}
                />
              ) : (
                <p>
                  The screenshot the desktop takes during the run shows here.
                </p>
              )}
              {running ? <span className="ks-run-scan" aria-hidden /> : null}
            </div>
          </div>
        </div>

        <div className="ks-run-tape">
          <div className="ks-run-tape-head">
            <span>Every step, as it happened</span>
            {total ? <span>{(total / 1000).toFixed(1)} s in all</span> : null}
          </div>
          <ol
            style={{
              ["--done" as string]: steps.length ? done / steps.length : 0,
            }}
          >
            <span className="ks-run-rail" aria-hidden>
              <i />
            </span>
            {steps.map((s, i) => {
              const isOpen = open === s.key
              return (
                <li key={s.key} data-state={s.status}>
                  <button
                    type="button"
                    className="ks-run-step"
                    aria-expanded={s.output ? isOpen : undefined}
                    disabled={!s.output}
                    onClick={() => setOpen(isOpen ? null : s.key)}
                  >
                    <span className="ks-run-dot" aria-hidden />
                    <span className="sr-only">{SAY[s.status]}:</span>
                    <span className="ks-run-n">{i + 1}</span>
                    <span className="ks-run-label">
                      {s.label}
                      <code>{s.tool}</code>
                    </span>
                    <span className="ks-run-ms">
                      {s.ms != null ? `${(s.ms / 1000).toFixed(1)} s` : ""}
                    </span>
                  </button>
                  {s.output && isOpen ? <pre>{s.output}</pre> : null}
                </li>
              )
            })}
          </ol>
          <p className="ks-run-foot">
            Tap a step to see what it returned. The run number is kept on the
            desktop&rsquo;s own disk, so it only goes up if the desktop really
            keeps its state between runs.
          </p>
        </div>
      </div>
    </div>
  )
}
