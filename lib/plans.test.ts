import assert from "node:assert/strict"
import test from "node:test"

import { entitlementsForRuntime, PLAN_CATALOG } from "./plans"

test("development removes the daily MCP tool-call cap and leaves other limits", () => {
  const free = entitlementsForRuntime(PLAN_CATALOG.free, "development")
  assert.equal(free.dailyMcpCallsLimit, null)
  assert.equal(free.maxSnapshots, PLAN_CATALOG.free.maxSnapshots)
  assert.equal(
    free.sandboxTimeoutSeconds,
    PLAN_CATALOG.free.sandboxTimeoutSeconds
  )

  const personal = entitlementsForRuntime(PLAN_CATALOG.personal, "development")
  assert.equal(personal.dailyMcpCallsLimit, null)
})

test("production keeps the free-tier daily MCP tool-call cap", () => {
  const free = entitlementsForRuntime(PLAN_CATALOG.free, "production")
  assert.equal(free.dailyMcpCallsLimit, 300)
  assert.equal(free, PLAN_CATALOG.free)
})
