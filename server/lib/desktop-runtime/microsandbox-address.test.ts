import assert from "node:assert/strict"
import test from "node:test"

import type * as AddressModule from "./microsandbox-address"

const { microsandboxName, microsandboxVncPort, microsandboxVncUrl } =
  (await import(
    new URL("./microsandbox-address.ts", import.meta.url).href
  )) as typeof AddressModule

test("microsandboxName keeps a stable dns-safe name", () => {
  assert.equal(microsandboxName("User_1"), "desk-user-1")
  assert.equal(microsandboxName("***"), "desk-default")
  assert.equal(microsandboxName("User_1"), microsandboxName("user_1"))
})

test("microsandboxVncPort stays in the published range for one name", () => {
  const port = microsandboxVncPort("desk-user-1")
  assert.equal(port, microsandboxVncPort("desk-user-1"))
  assert.ok(port >= 20_000)
  assert.ok(port < 21_000)
})

test("microsandboxVncUrl points at noVNC on that port", () => {
  const name = "desk-user-1"
  const port = microsandboxVncPort(name)
  assert.equal(
    microsandboxVncUrl(name, "127.0.0.1"),
    `http://127.0.0.1:${port}/vnc.html?autoconnect=true&resize=scale`
  )
  assert.equal(
    microsandboxVncUrl(name, "127.0.0.1", { viewOnly: true }),
    `http://127.0.0.1:${port}/vnc.html?autoconnect=true&resize=scale&view_only=true`
  )
})
