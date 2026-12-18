"use client"

import { useEffect, useRef, useState } from "react"

import type { DemoRun } from "@/server/lib/demo"

// Same text on the server and in the browser (no locale formatting), so hydration matches.
const fmtTime = (iso?: string) =>
  iso ? `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC` : ""

// Read out for screen readers; sighted readers get the state lamp.
const MARK: Record<string, string> = {
  pending: "Waiting:",
  running: "Running:",
  ok: "Done:",
  error: "Failed:",
}

export function LiveDemo({ initial }: { initial: DemoRun | null }) {
  const [run, setRun] = useState<DemoRun | null>(initial)
  const [note, setNote] = useState("")
  const [starting, setStarting] = useState(false)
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
          setNote("A run was already going. You're watching it live.")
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
  const total = run?.steps.reduce((a, s) => a + (s.ms ?? 0), 0) ?? 0

  return (
    <div className="pp-sheet lg" style={{ ["--r" as string]: "26px" }}>
      <div className="pp-log-head">
        <button
          type="button"
          className="pp-btn pp-btn--solid"
          onClick={start}
          disabled={starting || running}
        >
          {running ? "Running…" : starting ? "Starting…" : "Run it live"}
        </button>
        <p className="pp-log-meta" aria-live="polite">
          {note ||
            (run
              ? `${running ? "Live now" : run.status === "done" ? "Last run" : "Last run stopped early"} · ${fmtTime(run.startedAt)}${run.runNumber ? ` · run #${run.runNumber} on this desktop` : ""}`
              : "No run yet. Start the first one.")}
        </p>
      </div>

      {run ? (
        <>
          <div className="pp-log-cols" aria-hidden>
            <span>No.</span>
            <span>Step and tool</span>
            <span>Time</span>
          </div>
          <ol className="pp-log">
            {run.steps.map((s) => (
              <li key={s.key} data-state={s.status}>
                <span className="pp-log-no">
                  <span className="pp-dot" aria-hidden />
                  <span className="sr-only">{MARK[s.status]}</span>
                </span>
                <div>
                  <div className="pp-log-row">
                    <b>{s.label}</b>
                    <code>{s.tool}</code>
                    {s.ms != null ? (
                      <span className="pp-log-ms">
                        {(s.ms / 1000).toFixed(1)} s
                      </span>
                    ) : null}
                  </div>
                  {s.output ? <pre>{s.output}</pre> : null}
                </div>
              </li>
            ))}
          </ol>
          {run.screenshot ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              className="pp-log-shot"
              src={run.screenshot}
              alt="Screenshot the desktop took during this run: Chrome open on example.com"
              width={1920}
              height={1080}
            />
          ) : null}
          <p className="pp-log-foot">
            {run.sandboxId ? (
              <>
                Sandbox <code>{run.sandboxId}</code>.{" "}
              </>
            ) : null}
            {total ? `${(total / 1000).toFixed(1)} s of work. ` : null}
            The run counter is kept on the desktop's own disk, so it only goes
            up if the desktop really persists between runs.
          </p>
        </>
      ) : null}
    </div>
  )
}
