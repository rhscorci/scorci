import assert from "node:assert/strict"
import test from "node:test"

import type * as AuditModule from "./audit-summary"

const { characterAudit, scrubAuditSummary } = (await import(
  new URL("./audit-summary.ts", import.meta.url).href
)) as typeof AuditModule

const typed = "correct-horse-battery"
const command = "curl https://example.test/secret-token"

test("audit summaries keep length metadata and drop typed text and commands", () => {
  const typeSummary = characterAudit("type", typed.length, ["enter"])
  const shellSummary = characterAudit("shell", command.length, ["exit 0"])
  assert.equal(typeSummary, `type (${typed.length} characters, enter)`)
  assert.equal(shellSummary, `shell (${command.length} characters, exit 0)`)
  assert.equal(typeSummary.includes(typed), false)
  assert.equal(shellSummary.includes(command), false)
  assert.equal(shellSummary.includes("secret-token"), false)
})

test("scrub replaces stored type, shell, key, screenshot, and code content", () => {
  assert.equal(
    scrubAuditSummary("desktop_type", `type "${typed}" + Enter`),
    "type (legacy content removed)"
  )
  assert.equal(
    scrubAuditSummary("desktop_shell", `${command} (exit 0)`),
    "shell (legacy content removed)"
  )
  assert.equal(
    scrubAuditSummary("desktop_browser", `browser press ${typed}`),
    "browser press (legacy content removed)"
  )
  assert.equal(
    scrubAuditSummary("desktop_screenshot", "A".repeat(201)),
    "screenshot (legacy content removed)"
  )
  assert.equal(
    scrubAuditSummary("human.help.code", `submitted ${typed}`),
    "code submit (legacy content removed)"
  )
  assert.equal(
    scrubAuditSummary("desktop_type", "type (4 characters, enter)"),
    null
  )
  assert.equal(scrubAuditSummary("desktop_click", "left click (1, 2)"), null)
  assert.equal(scrubAuditSummary("human.help.code", "code submitted"), null)
})
