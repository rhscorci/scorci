"use client"

import Link from "next/link"
import { useEffect, useState } from "react"

import { ReplayViewer, type ReplayReport } from "./replay-viewer"

/** Public, read-only replay opened from a share link. */
export function SharedReplay({ token }: { token: string }) {
  const [report, setReport] = useState<ReplayReport | null>(null)
  const [missing, setMissing] = useState(false)

  useEffect(() => {
    void (async () => {
      const r = await fetch(`/api/replay/${encodeURIComponent(token)}`)
      if (!r.ok) {
        setMissing(true)
        return
      }
      setReport(await r.json())
    })()
  }, [token])

  return (
    <section className="rp-page" aria-label="Shared replay">
      <header className="rp-page-head">
        <h1>{report?.run.title || "A recorded agent run"}</h1>
        <p>
          Every step this agent took, with the picture after each one. Use the
          arrow keys or the scrubber to move through it.
        </p>
      </header>
      {missing ? (
        <p className="rp-empty">
          This replay is no longer shared, or it expired.{" "}
          <Link href="/">See what Scorci does</Link>.
        </p>
      ) : report ? (
        <ReplayViewer
          report={report}
          frameUrl={(id) =>
            `/api/replay/${encodeURIComponent(token)}/frames/${id}`
          }
        />
      ) : (
        <p className="rp-empty">Loading replay…</p>
      )}
      <p className="rp-page-cta">
        Record your own agent&rsquo;s runs.{" "}
        <Link href="/auth/sign-up">Start free</Link>
      </p>
    </section>
  )
}
