import assert from "node:assert/strict"
import test from "node:test"

import type * as AddressModule from "../desktop-runtime/microsandbox-address"
import type * as GateModule from "./gate"

const { decideVncProxy } = (await import(
  new URL("./gate.ts", import.meta.url).href
)) as typeof GateModule
const { microsandboxVncPort } = (await import(
  new URL("../desktop-runtime/microsandbox-address.ts", import.meta.url).href
)) as typeof AddressModule

const ownerDesktop = {
  userId: "user-a",
  sandboxId: "desk-user-a",
  status: "running",
}

test("missing session is 401 even when a desktop row exists", () => {
  const decision = decideVncProxy({
    sessionUserId: null,
    desktop: ownerDesktop,
    stream: { ok: false, status: 403, code: "FORBIDDEN", message: "no" },
  })
  assert.deepEqual(decision, {
    ok: false,
    status: 401,
    code: "UNAUTHORIZED",
    message: "Authentication required",
  })
})

test("another user's desktop is rejected with the stream status", () => {
  const decision = decideVncProxy({
    sessionUserId: "user-b",
    desktop: ownerDesktop,
    stream: {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "Access denied for this desktop stream.",
    },
  })
  assert.equal(decision.ok, false)
  if (decision.ok) return
  assert.equal(decision.status, 403)
  assert.equal(decision.code, "FORBIDDEN")
})

test("the owner of a running desktop is allowed on the sandbox port", () => {
  const decision = decideVncProxy({
    sessionUserId: "user-a",
    desktop: ownerDesktop,
    stream: { ok: true },
  })
  assert.deepEqual(decision, {
    ok: true,
    sandboxId: "desk-user-a",
    upstreamPort: microsandboxVncPort("desk-user-a"),
  })
})
