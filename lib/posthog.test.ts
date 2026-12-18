import assert from "node:assert/strict"
import test from "node:test"

import type * as PostHogModule from "./posthog"

const { isVncDocumentPath, posthogIdentityAction } = (await import(
  new URL("./posthog.ts", import.meta.url).href
)) as typeof PostHogModule

test("the noVNC document path is excluded", () => {
  assert.equal(isVncDocumentPath("/api/desktop/vnc/desk_1/vnc.html"), true)
  assert.equal(isVncDocumentPath("/api/desktop/vnc/"), true)
  assert.equal(isVncDocumentPath("/desktop"), false)
  assert.equal(isVncDocumentPath("/api/desktop/help"), false)
})

test("identity follows the signed-in user id and resets after that user leaves", () => {
  assert.deepEqual(
    posthogIdentityAction({
      userId: null,
      sessionPending: true,
      knownUserId: null,
      sdkIdentified: false,
    }),
    { action: "skip", knownUserId: null }
  )
  assert.deepEqual(
    posthogIdentityAction({
      userId: "user_1",
      sessionPending: false,
      knownUserId: null,
      sdkIdentified: false,
    }),
    { action: "identify", knownUserId: "user_1" }
  )
  assert.deepEqual(
    posthogIdentityAction({
      userId: "user_1",
      sessionPending: false,
      knownUserId: "user_1",
      sdkIdentified: true,
    }),
    { action: "skip", knownUserId: "user_1" }
  )
  assert.deepEqual(
    posthogIdentityAction({
      userId: null,
      sessionPending: false,
      knownUserId: "user_1",
      sdkIdentified: true,
    }),
    { action: "reset", knownUserId: null }
  )
  assert.deepEqual(
    posthogIdentityAction({
      userId: null,
      sessionPending: false,
      knownUserId: null,
      sdkIdentified: true,
    }),
    { action: "reset", knownUserId: null }
  )
  assert.deepEqual(
    posthogIdentityAction({
      userId: null,
      sessionPending: false,
      knownUserId: null,
      sdkIdentified: false,
    }),
    { action: "skip", knownUserId: null }
  )
})
