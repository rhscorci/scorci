import assert from "node:assert/strict"
import test from "node:test"

import type * as AccessModule from "./desktop-access"

const { decideTeammateDesktopAccess } = (await import(
  new URL("./desktop-access.ts", import.meta.url).href
)) as typeof AccessModule

const owner = "user-owner"
const admin = "user-admin"
const member = "user-member"

test("an admin is denied a teammate's private desktop", () => {
  const decision = decideTeammateDesktopAccess({
    viewerUserId: admin,
    ownerUserId: owner,
    sharedWithOrg: false,
  })
  assert.deepEqual(decision, { ok: false, code: "DESKTOP_PRIVATE" })
})

test("the owner is allowed on a private desktop", () => {
  const decision = decideTeammateDesktopAccess({
    viewerUserId: owner,
    ownerUserId: owner,
    sharedWithOrg: false,
  })
  assert.deepEqual(decision, { ok: true })
})

test("shared desktop access stays open for members and admins", () => {
  for (const viewerUserId of [member, admin]) {
    const decision = decideTeammateDesktopAccess({
      viewerUserId,
      ownerUserId: owner,
      sharedWithOrg: true,
    })
    assert.deepEqual(decision, { ok: true })
  }
})
