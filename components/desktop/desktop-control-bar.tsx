"use client"

import { Eye, MousePointerClick } from "lucide-react"

type DesktopControlBarProps = {
  isControlling: boolean
  canTakeControl: boolean
  busy: boolean
  takeoverActive: boolean
  takeoverByName?: string | null
  onToggleControl: () => void
  /** The agent's latest action, shown as a live caption under the screen. */
  now?: { action: string; summary: string; at: string } | null
}

function ago(at: string) {
  const s = Math.max(
    0,
    Math.round((Date.now() - new Date(at).getTime()) / 1000)
  )
  if (s < 60) return `${s}s ago`
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  return `${Math.round(m / 60)} h ago`
}

/**
 * Floating bottom bezel pill for switching between watch-only mode and
 * interactive desktop control.
 */
export function DesktopControlBar({
  isControlling,
  canTakeControl,
  busy,
  takeoverActive,
  takeoverByName,
  onToggleControl,
  now,
}: DesktopControlBarProps) {
  return (
    <div className="pp-bar flex items-center justify-between gap-4 border-t border-[var(--border-subtle)] bg-[var(--bg-desk)] px-4 py-3">
      <p className="pp-now" aria-live="polite">
        <span className="pp-now-dot" aria-hidden />
        {now ? (
          <>
            <b>{now.action}</b>
            <span className="pp-now-sum">{now.summary}</span>
            <time dateTime={now.at}>{ago(now.at)}</time>
          </>
        ) : (
          <span className="pp-now-sum">
            Waiting for your agent&rsquo;s first move.
          </span>
        )}
      </p>
      <div
        className={`inline-flex items-center gap-2 rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-chrome)] pl-3.5 text-xs font-medium text-[var(--fg-muted)] ${
          canTakeControl ? "p-1" : "py-1.5 pr-3.5"
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          {isControlling ? (
            <>
              <MousePointerClick
                className="size-3.5 text-[var(--red)]"
                aria-hidden
              />
              <span className="text-[var(--fg-ink)]">In control</span>
            </>
          ) : (
            <>
              <Eye className="size-3.5 text-[var(--fg-muted)]" aria-hidden />
              <span className="text-[var(--fg-ink)]">Watching</span>
              {takeoverActive && takeoverByName ? (
                <span className="max-w-[140px] truncate text-[var(--fg-muted)]">
                  · {takeoverByName} in control
                </span>
              ) : null}
            </>
          )}
        </span>

        {canTakeControl ? (
          <button
            type="button"
            disabled={busy}
            aria-pressed={isControlling}
            onClick={onToggleControl}
            className={`cursor-pointer rounded-[9px] px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--red)] disabled:cursor-not-allowed disabled:opacity-50 ${
              isControlling
                ? "bg-[var(--red)] text-[var(--on-red)] hover:bg-[var(--red-2)]"
                : "border border-[var(--border-strong)] bg-transparent text-[var(--fg-ink)] hover:border-[var(--ink-2)]"
            }`}
          >
            {isControlling
              ? busy
                ? "Releasing..."
                : "Release control"
              : busy
                ? "Taking control..."
                : "Take control"}
          </button>
        ) : null}
      </div>
    </div>
  )
}
