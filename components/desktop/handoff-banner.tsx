"use client"

import type { HandoffState } from "@/lib/handoff"

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--red)]"

export function HandoffBanner({
  handoff,
  controlling,
  busy,
  canTakeControl,
  declineNote,
  onDeclineNote,
  onTakeControl,
  onDone,
  onDecline,
  alerts,
  onEnableAlerts,
}: {
  handoff: Extract<HandoffState, { phase: "open" }>
  controlling: boolean
  busy: boolean
  canTakeControl: boolean
  declineNote: string
  onDeclineNote: (value: string) => void
  onTakeControl: () => void
  onDone: () => void
  onDecline: () => void
  alerts: NotificationPermission | "unsupported"
  onEnableAlerts: () => void
}) {
  const detail = [
    handoff.activity ? `doing ${handoff.activity}` : null,
    handoff.deadlineLabel,
  ]
    .filter(Boolean)
    .join(" · ")

  return (
    <div className="border-b border-[var(--red)] bg-[var(--bg-paper)] px-3.5 py-2 text-[var(--fg-ink)]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="shrink-0 font-mono text-[11px] text-[var(--red)]">
          handoff
        </p>
        <p
          className="min-w-0 flex-1 truncate text-sm font-medium"
          title={[handoff.headline, detail].filter(Boolean).join(" · ")}
        >
          {handoff.headline}
          {detail ? (
            <span className="ml-2 font-mono text-[11px] font-normal text-[var(--fg-muted)]">
              {detail}
            </span>
          ) : null}
        </p>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {canTakeControl && !controlling ? (
            <button
              type="button"
              disabled={busy}
              onClick={onTakeControl}
              className={`btn-aqua inline-flex min-h-8 items-center px-3 font-mono text-[11px] font-medium disabled:opacity-50 ${focusRing}`}
            >
              Take control
            </button>
          ) : null}
          <button
            type="button"
            disabled={busy}
            onClick={onDone}
            className={`btn-paper inline-flex min-h-8 items-center px-3 font-mono text-[11px] font-medium disabled:opacity-50 ${focusRing}`}
          >
            Done, hand back
          </button>
          {alerts === "default" ? (
            <button
              type="button"
              onClick={onEnableAlerts}
              className={`font-mono text-[11px] text-[var(--fg-muted)] underline-offset-4 hover:underline ${focusRing}`}
            >
              alert me
            </button>
          ) : null}
        </div>
      </div>
      <form
        className="mt-2 flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          onDecline()
        }}
      >
        {handoff.secretNote ? (
          <p
            className="min-w-0 flex-1 truncate font-mono text-[11px] text-[var(--fg-muted)]"
            title={handoff.secretNote}
          >
            The agent can still see this page until you take control.
          </p>
        ) : (
          <span className="min-w-0 flex-1" />
        )}
        <label className="sr-only" htmlFor={`decline-${handoff.notice.id}`}>
          Why you cannot do this
        </label>
        <input
          id={`decline-${handoff.notice.id}`}
          value={declineNote}
          onChange={(event) => onDeclineNote(event.target.value)}
          placeholder="optional reason"
          className={`h-8 w-40 shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 font-mono text-[11px] text-[var(--fg-ink)] sm:w-56 ${focusRing}`}
        />
        <button
          type="submit"
          disabled={busy}
          className={`inline-flex h-8 shrink-0 items-center font-mono text-[11px] text-[var(--danger)] disabled:opacity-50 ${focusRing}`}
        >
          Can&apos;t do this
        </button>
      </form>
    </div>
  )
}
