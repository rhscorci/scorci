import assert from "node:assert/strict"
import test from "node:test"

import type * as LifecycleModule from "./desktop-lifecycle"

const {
  activityTouchesDesktop,
  admitRunningDesktop,
  desktopIsIdle,
  memoryReleaseSteps,
  parseMemAvailableMib,
  reconcileDesktopStatus,
  shouldStopDuringReconcile,
} = (await import(
  new URL("./desktop-lifecycle.ts", import.meta.url).href
)) as typeof LifecycleModule

test("a running row with a crashed or missing vm becomes error and can be opened again", () => {
  assert.deepEqual(
    reconcileDesktopStatus({
      dbStatus: "running",
      hasSandboxId: true,
      observed: "crashed",
    }),
    { status: "error", clearVnc: true }
  )
  assert.deepEqual(
    reconcileDesktopStatus({
      dbStatus: "paused",
      hasSandboxId: true,
      observed: "missing",
    }),
    { status: "error", clearVnc: true }
  )
  assert.deepEqual(
    reconcileDesktopStatus({
      dbStatus: "running",
      hasSandboxId: false,
      observed: null,
    }),
    { status: "error", clearVnc: true }
  )
})

test("a pause the app asked for stays paused when microsandbox reports crashed", () => {
  for (const dbStatus of ["paused", "pausing"] as const) {
    for (const observed of ["crashed", "stopped"] as const) {
      assert.deepEqual(
        reconcileDesktopStatus({
          dbStatus,
          hasSandboxId: true,
          observed,
        }),
        { status: "paused", clearVnc: true }
      )
    }
  }
  assert.deepEqual(
    reconcileDesktopStatus({
      dbStatus: "pausing",
      hasSandboxId: true,
      observed: "running",
    }),
    { status: "pausing", clearVnc: true }
  )
})

test("reconcile never stops or pauses a sandbox", () => {
  for (const observed of [
    "running",
    "paused",
    "stopped",
    "crashed",
    "missing",
    null,
  ] as const) {
    assert.equal(shouldStopDuringReconcile(observed, "microsandbox"), false)
    assert.equal(shouldStopDuringReconcile(observed, "e2b"), false)
  }
})

test("a live vm stays running and a stopped-but-kept vm stays paused", () => {
  assert.deepEqual(
    reconcileDesktopStatus({
      dbStatus: "error",
      hasSandboxId: true,
      observed: "running",
    }),
    { status: "running", clearVnc: false }
  )
  assert.deepEqual(
    reconcileDesktopStatus({
      dbStatus: "running",
      hasSandboxId: true,
      observed: "stopped",
    }),
    { status: "paused", clearVnc: true }
  )
  assert.deepEqual(
    reconcileDesktopStatus({
      dbStatus: "paused",
      hasSandboxId: true,
      observed: "paused",
    }),
    { status: "paused", clearVnc: true }
  )
})

test("starting a desktop is refused when the host is at the running cap or short on memory", () => {
  const full = admitRunningDesktop({
    alreadyRunning: false,
    otherLive: 7,
    cap: 7,
    memAvailableMib: 8000,
    vmMemoryMib: 1536,
    headroomMib: 2048,
  })
  assert.equal(full.ok, false)
  if (!full.ok) assert.match(full.message, /already running 7 desktops/)

  const tight = admitRunningDesktop({
    alreadyRunning: false,
    otherLive: 1,
    cap: 7,
    memAvailableMib: 3000,
    vmMemoryMib: 1536,
    headroomMib: 2048,
  })
  assert.equal(tight.ok, false)
  if (!tight.ok) assert.match(tight.message, /Not enough free memory/)

  const attached = admitRunningDesktop({
    alreadyRunning: true,
    otherLive: 7,
    cap: 7,
    memAvailableMib: 100,
    vmMemoryMib: 1536,
    headroomMib: 2048,
  })
  assert.equal(attached.ok, true)

  assert.equal(
    parseMemAvailableMib("MemTotal: 16384 kB\nMemAvailable: 3145728 kB\n"),
    3072
  )
  assert.equal(parseMemAvailableMib("nope"), null)
})

test("a running desktop pauses after the idle window, and a fresh agent action resets it", () => {
  const now = new Date("2026-12-10T16:30:00Z")
  const idleMs = 20 * 60 * 1000
  assert.equal(
    desktopIsIdle(new Date("2026-12-10T16:09:00Z"), now, idleMs),
    true
  )
  assert.equal(
    desktopIsIdle(new Date("2026-12-10T16:20:00Z"), now, idleMs),
    false
  )
  const incident = new Date("2026-12-10T19:24:12Z")
  assert.equal(
    desktopIsIdle(new Date("2026-12-10T19:08:12Z"), incident, idleMs),
    false
  )
  assert.equal(
    desktopIsIdle(new Date("2026-12-10T19:04:12Z"), incident, idleMs),
    true
  )
  assert.equal(desktopIsIdle(null, now, idleMs), true)
  assert.equal(desktopIsIdle(null, now, 0), false)
})

test("agent and human desktop actions count as activity, system bookkeeping does not", () => {
  assert.equal(activityTouchesDesktop("agent"), true)
  assert.equal(activityTouchesDesktop("human"), true)
  assert.equal(activityTouchesDesktop("system"), false)
})

test("pause frees a resident vm by stopping it, including a legacy resident pause", () => {
  assert.equal(memoryReleaseSteps("running"), "stop")
  assert.equal(memoryReleaseSteps("paused"), "resume-then-stop")
  assert.equal(memoryReleaseSteps("stopped"), "none")
  assert.equal(memoryReleaseSteps("missing"), "none")
  assert.equal(memoryReleaseSteps("crashed"), "stop")
})

test("reconcile is idempotent and does not invent a sandbox for a stopped desktop", () => {
  const stopped = reconcileDesktopStatus({
    dbStatus: "stopped",
    hasSandboxId: false,
    observed: null,
  })
  assert.deepEqual(stopped, { status: "stopped", clearVnc: true })
  assert.deepEqual(
    reconcileDesktopStatus({
      dbStatus: stopped.status,
      hasSandboxId: false,
      observed: null,
    }),
    stopped
  )
})
