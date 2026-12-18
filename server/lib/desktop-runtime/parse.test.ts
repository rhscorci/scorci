import assert from "node:assert/strict"
import test from "node:test"

import type * as TypesModule from "./types"

const { DesktopRuntimeError, parseDesktopRuntime } = (await import(
  new URL("./types.ts", import.meta.url).href
)) as typeof TypesModule

test("parseDesktopRuntime treats unset, empty, and whitespace as microsandbox", () => {
  assert.equal(parseDesktopRuntime(undefined), "microsandbox")
  assert.equal(parseDesktopRuntime(""), "microsandbox")
  assert.equal(parseDesktopRuntime(" microsandbox "), "microsandbox")
})

test("parseDesktopRuntime accepts e2b", () => {
  assert.equal(parseDesktopRuntime("e2b"), "e2b")
  assert.equal(parseDesktopRuntime(" e2b "), "e2b")
})

test("parseDesktopRuntime rejects unknown runtimes", () => {
  for (const raw of ["firecracker", "docker"]) {
    assert.throws(
      () => parseDesktopRuntime(raw),
      (error: unknown) => {
        assert.ok(error instanceof DesktopRuntimeError)
        assert.equal(error.code, "DESKTOP_RUNTIME_UNKNOWN")
        assert.equal(error.status, 500)
        return true
      }
    )
  }
})
