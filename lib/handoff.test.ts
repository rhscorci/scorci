import assert from "node:assert/strict"
import test from "node:test"

import type * as Handoff from "./handoff"

const {
  SECRET_HANDOFF_NOTE,
  handoffAlert,
  handoffDocumentTitle,
  handoffState,
  presentHandoffAudit,
} = (await import(
  new URL("./handoff.ts", import.meta.url).href
)) as typeof Handoff

type HandoffNotice = Handoff.HandoffNotice

function notice(overrides: Partial<HandoffNotice> = {}): HandoffNotice {
  return {
    id: "req-1",
    kind: "2fa",
    host: "github.com",
    reason: "log in to GitHub (2FA)",
    activity: "opened https://github.com/login",
    createdAt: "2026-12-03T00:00:00.000Z",
    expiresAt: null,
    ...overrides,
  }
}

test("no pending help is a closed handoff", () => {
  assert.deepEqual(handoffState([]), { phase: "idle" })
})

test("the oldest request is the open handoff and carries the reason", () => {
  const state = handoffState([
    notice({ id: "later", createdAt: "2026-12-03T00:05:00.000Z" }),
    notice({
      id: "earlier",
      createdAt: "2026-12-03T00:01:00.000Z",
      reason: "log in to GitHub (2FA)",
      activity: "filling the password form",
    }),
  ])
  assert.equal(state.phase, "open")
  if (state.phase !== "open") return
  assert.equal(state.notice.id, "earlier")
  assert.equal(state.headline, "Agent needs you: log in to GitHub (2FA)")
  assert.equal(state.activity, "filling the password form")
  assert.equal(state.deadlineLabel, null)
})

test("a missing reason falls back to the kind and host", () => {
  const state = handoffState([
    notice({
      reason: null,
      kind: "captcha",
      host: "example.com",
      activity: null,
    }),
  ])
  assert.equal(state.phase, "open")
  if (state.phase !== "open") return
  assert.equal(state.headline, "Agent needs you: a captcha at example.com")
  assert.equal(state.activity, null)
  assert.equal(state.secret, false)
  assert.equal(state.secretNote, null)
})

test("a sign-in handoff says what actually pauses", () => {
  const state = handoffState([notice({ kind: "2fa" })])
  assert.equal(state.phase, "open")
  if (state.phase !== "open") return
  assert.equal(state.secret, true)
  assert.equal(state.secretNote, SECRET_HANDOFF_NOTE)
  assert.match(state.secretNote, /Before you take control/)
})

test("a deadline is shown only when the notice has one", () => {
  const now = new Date("2026-12-03T00:00:30.000Z")
  const state = handoffState(
    [notice({ expiresAt: "2026-12-03T00:02:00.000Z" })],
    now
  )
  assert.equal(state.phase, "open")
  if (state.phase !== "open") return
  assert.equal(state.deadlineLabel, "Times out in 2m")
})

test("the tab title badges an open handoff and clears when it closes", () => {
  assert.equal(
    handoffDocumentTitle(true, "scorci"),
    "⏸ needs you · scorci"
  )
  assert.equal(handoffDocumentTitle(false, "scorci"), "scorci")
})

test("a notification fires when a handoff opens in a hidden tab that already allowed alerts", () => {
  const next = handoffState([notice()])
  const alert = handoffAlert({
    previous: { phase: "idle" },
    next,
    tabHidden: true,
    permission: "granted",
  })
  assert.equal(alert?.title, "Scorci needs you")
  assert.match(alert?.body ?? "", /log in to GitHub/)
})

test("a notification stays quiet without permission, on a visible tab, or for the same open request", () => {
  const next = handoffState([notice()])
  assert.equal(
    handoffAlert({
      previous: { phase: "idle" },
      next,
      tabHidden: true,
      permission: "default",
    }),
    null
  )
  assert.equal(
    handoffAlert({
      previous: { phase: "idle" },
      next,
      tabHidden: false,
      permission: "granted",
    }),
    null
  )
  assert.equal(
    handoffAlert({
      previous: next,
      next,
      tabHidden: true,
      permission: "granted",
    }),
    null
  )
})

test("handoff audit rows become cards and resolved ones keep a duration", () => {
  const asked = presentHandoffAudit({
    tool: "human.help.request",
    summary: "help requested kind=2fa host=github.com",
  })
  assert.equal(asked.card, true)
  if (!asked.card) return
  assert.equal(asked.title, "Asked for help")
  assert.equal(asked.durationLabel, null)

  const done = presentHandoffAudit({
    tool: "human.help.resolved",
    summary: "help resolved kind=2fa host=github.com duration=2m 4s",
  })
  assert.equal(done.card, true)
  if (!done.card) return
  assert.equal(done.outcome, "resolved")
  assert.equal(done.durationLabel, "2m 4s")
  assert.equal(done.detail.includes("duration="), false)

  const plain = presentHandoffAudit({
    tool: "desktop_screenshot",
    summary: "captured DISPLAY=:99 PNG",
  })
  assert.equal(plain.card, false)
})
