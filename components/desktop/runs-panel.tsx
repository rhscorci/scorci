"use client"

import { Check, Copy, X } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"

import { ReplayViewer, type ReplayReport } from "./replay-viewer"

type RunRow = {
  id: string
  title: string | null
  steps: number
  startedAt: string
  lastStepAt: string
  endedAt: string | null
  shared: boolean
}

function when(iso: string) {
  const d = new Date(iso)
  const same = d.toDateString() === new Date().toDateString()
  return same
    ? d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

/** Recorded runs of the agent, each opening into a step-by-step replay. */
export function RunsPanel({ live }: { live: boolean }) {
  const [runs, setRuns] = useState<RunRow[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)

  const load = useCallback(async () => {
    const r = await fetch("/api/runs", { credentials: "same-origin" })
    if (r.ok) setRuns((await r.json()) as RunRow[])
  }, [])

  useEffect(() => {
    void load()
    if (!live) return
    const t = window.setInterval(() => void load(), 15000)
    return () => window.clearInterval(t)
  }, [load, live])

  return (
    <section
      className="mt-3 border-t border-[var(--border-subtle)] pt-3"
      aria-label="Replays"
    >
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="pp-console-h">Replays</h2>
        <span className="text-[11px] text-[var(--fg-muted)]">
          {runs ? `${runs.length} runs` : ""}
        </span>
      </div>
      {runs === null ? (
        <p className="text-[13px] text-[var(--fg-muted)]">Loading runs…</p>
      ) : runs.length === 0 ? (
        <p className="text-[13px] leading-relaxed text-[var(--fg-muted)]">
          Every run your agent makes is recorded here, step by step, so you can
          play it back.
        </p>
      ) : (
        <ul className="rp-list">
          {runs.slice(0, 6).map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => setOpen(r.id)}>
                <span className="rp-list-title">
                  {r.title || `Run at ${when(r.startedAt)}`}
                </span>
                <span className="rp-list-meta">
                  {r.steps} steps{r.shared ? " · shared" : ""}
                  {!r.endedAt ? " · live" : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open ? (
        <ReplayDialog
          runId={open}
          onClose={() => {
            setOpen(null)
            void load()
          }}
        />
      ) : null}
    </section>
  )
}

function ReplayDialog({
  runId,
  onClose,
}: {
  runId: string
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [report, setReport] = useState<
    (ReplayReport & { shareToken: string | null }) | null
  >(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    ref.current?.showModal()
    void (async () => {
      const r = await fetch(`/api/runs/${runId}`, {
        credentials: "same-origin",
      })
      if (!r.ok) {
        setError("This run could not be loaded. It may have expired.")
        return
      }
      setReport(await r.json())
    })()
  }, [runId])

  const share = async (on: boolean) => {
    setBusy(true)
    const r = await fetch(`/api/runs/${runId}`, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ shared: on }),
    })
    setBusy(false)
    if (!r.ok) {
      setError("Sharing could not be changed. Try again.")
      return
    }
    const { shareToken } = (await r.json()) as { shareToken: string | null }
    setReport((p) =>
      p ? { ...p, shareToken, run: { ...p.run, shared: !!shareToken } } : p
    )
  }

  const link = report?.shareToken
    ? `${window.location.origin}/r/${report.shareToken}`
    : null

  return (
    <dialog
      ref={ref}
      className="rp-dialog"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close()
      }}
      aria-label="Replay"
    >
      <div className="rp-dialog-in">
        <header className="rp-dialog-head">
          <h2>
            {report?.run.title ||
              (report ? `Run at ${when(report.run.startedAt)}` : "Replay")}
          </h2>
          <div className="rp-share">
            {link ? (
              <>
                <button
                  type="button"
                  className="rp-pill"
                  onClick={() => {
                    void navigator.clipboard.writeText(link)
                    setCopied(true)
                    window.setTimeout(() => setCopied(false), 1600)
                  }}
                >
                  {copied ? (
                    <Check size={14} aria-hidden />
                  ) : (
                    <Copy size={14} aria-hidden />
                  )}
                  {copied ? "Link copied" : "Copy link"}
                </button>
                <button
                  type="button"
                  className="rp-pill rp-pill-quiet"
                  disabled={busy}
                  onClick={() => void share(false)}
                >
                  Stop sharing
                </button>
              </>
            ) : report ? (
              <button
                type="button"
                className="rp-pill"
                disabled={busy}
                onClick={() => void share(true)}
              >
                Share a link
              </button>
            ) : null}
            <button
              type="button"
              className="rp-x"
              onClick={() => ref.current?.close()}
              aria-label="Close replay"
            >
              <X size={18} aria-hidden />
            </button>
          </div>
        </header>
        {error ? (
          <p className="rp-empty">{error}</p>
        ) : report ? (
          <ReplayViewer
            report={report}
            frameUrl={(id) => `/api/runs/${runId}/frames/${id}`}
          />
        ) : (
          <p className="rp-empty">Loading replay…</p>
        )}
      </div>
    </dialog>
  )
}
