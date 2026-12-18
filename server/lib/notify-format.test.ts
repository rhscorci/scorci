import assert from "node:assert/strict"
import test from "node:test"

import type * as Fmt from "./notify-format"
import type * as Box from "./secret-box"

const fmt = (await import(
  new URL("./notify-format.ts", import.meta.url).href
)) as typeof Fmt
const box = (await import(
  new URL("./secret-box.ts", import.meta.url).href
)) as typeof Box

const LINK = "https://app.example/desktop?help=req-1"
const base = { at: "2026-12-13T00:00:00.000Z", link: LINK }

test("secret box round-trips and rejects tampering", () => {
  const key = box.deriveBoxKey("server-secret", "notify")
  const sealed = box.seal(key, "123:abc")
  assert.notEqual(sealed, "123:abc")
  assert.equal(box.open(key, sealed), "123:abc")
  const parts = sealed.split(".")
  parts[3] = Buffer.from("tampered").toString("base64url")
  assert.throws(() => box.open(key, parts.join(".")))
  assert.throws(() => box.open(box.deriveBoxKey("other", "notify"), sealed))
})

test("telegram target is validated and masked", () => {
  const bad = fmt.checkTarget({
    kind: "telegram",
    botToken: "nope",
    chatId: "1",
  })
  assert.equal(bad.ok, false)
  const good = fmt.checkTarget({
    kind: "telegram",
    botToken: "123456789:AAH-abcdefghijklmnopqrstuvwxyz012345",
    chatId: "987654321",
  })
  assert.equal(good.ok, true)
  if (good.ok) assert.equal(good.display, "Chat …4321")
})

test("slack and discord only accept their own webhook hosts", () => {
  assert.equal(
    fmt.checkTarget({ kind: "slack", url: "https://evil.example/services/x" })
      .ok,
    false
  )
  assert.equal(
    fmt.checkTarget({
      kind: "slack",
      url: "https://hooks.slack.com/services/T/B/X",
    }).ok,
    true
  )
  assert.equal(
    fmt.checkTarget({
      kind: "discord",
      url: "https://discord.com/api/webhooks/1/abc",
    }).ok,
    true
  )
  assert.equal(
    fmt.checkTarget({
      kind: "discord",
      url: "http://discord.com/api/webhooks/1/abc",
    }).ok,
    false
  )
})

test("generic webhook refuses private addresses and short secrets", () => {
  for (const url of [
    "https://localhost/hook",
    "https://127.0.0.1/hook",
    "https://10.0.0.5/hook",
    "https://169.254.169.254/latest",
    "https://[::1]/hook",
    "https://192.168.1.2/hook",
  ]) {
    assert.equal(
      fmt.checkTarget({ kind: "webhook", url, signingSecret: "x".repeat(20) })
        .ok,
      false,
      url
    )
  }
  assert.equal(
    fmt.checkTarget({
      kind: "webhook",
      url: "https://hooks.example.com/a",
      signingSecret: "short",
    }).ok,
    false
  )
  assert.equal(
    fmt.checkTarget({
      kind: "webhook",
      url: "https://hooks.example.com/a",
      signingSecret: "x".repeat(20),
    }).ok,
    true
  )
})

test("help alert names the kind and host only", () => {
  const payload = {
    ...base,
    event: "help_requested" as const,
    helpKind: "2fa",
    siteHost: "dashboard.stripe.com",
    requestId: "req-1",
  }
  assert.equal(
    fmt.headline(payload),
    "Scorci needs you: a sign-in code on dashboard.stripe.com"
  )
  const req = fmt.buildRequest(
    { kind: "slack", url: "https://hooks.slack.com/services/a" },
    payload
  )
  assert.match(req.body, /Open desktop/)
  assert.doesNotMatch(req.body, /password|code: \d/)
})

test("telegram request carries a button back to our desktop", () => {
  const req = fmt.buildRequest(
    { kind: "telegram", botToken: "1:abc", chatId: "42" },
    { ...base, event: "test" }
  )
  assert.equal(req.url, "https://api.telegram.org/bot1:abc/sendMessage")
  const body = JSON.parse(req.body)
  assert.equal(body.chat_id, "42")
  assert.equal(body.reply_markup.inline_keyboard[0][0].url, LINK)
})

test("webhook is signed over timestamp and body", () => {
  const target = {
    kind: "webhook" as const,
    url: "https://hooks.example.com/a",
    signingSecret: "s".repeat(20),
  }
  const req = fmt.buildRequest(
    target,
    { ...base, event: "desktop_stopped" },
    1700000000
  )
  assert.equal(req.headers["x-scorci-timestamp"], "1700000000")
  assert.equal(
    req.headers["x-scorci-signature"],
    `sha256=${fmt.signWebhook(target.signingSecret, 1700000000, req.body)}`
  )
})

test("discord alerts never ping anyone", () => {
  const req = fmt.buildRequest(
    { kind: "discord", url: "https://discord.com/api/webhooks/1/a" },
    { ...base, event: "quota_reached" }
  )
  assert.deepEqual(JSON.parse(req.body).allowed_mentions, { parse: [] })
})
