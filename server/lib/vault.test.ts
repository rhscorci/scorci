import assert from "node:assert/strict"
import test from "node:test"

import type * as Vault from "./vault"

const v = (await import(
  new URL("./vault.ts", import.meta.url).href
)) as typeof Vault

test("names are normalized and validated", () => {
  assert.deepEqual(v.checkSecretName(" github login "), {
    ok: true,
    name: "GITHUB_LOGIN",
  })
  assert.equal(v.checkSecretName("1abc").ok, false)
  assert.equal(v.checkSecretName("A").ok, false)
})

test("hosts normalize and pages must match over https", () => {
  assert.deepEqual(
    v.checkHosts([
      "https://GitHub.com/login",
      "*.stripe.com",
      "nonsense",
      "github.com",
    ]),
    {
      ok: true,
      hosts: ["github.com", "stripe.com"],
    }
  )
  assert.equal(v.checkHosts(["localhost"]).ok, false)
  assert.deepEqual(v.pageAllowed("https://github.com/login", ["github.com"]), {
    ok: true,
    host: "github.com",
  })
  assert.deepEqual(v.pageAllowed("https://gist.github.com/", ["github.com"]), {
    ok: true,
    host: "gist.github.com",
  })
  assert.equal(
    v.pageAllowed("https://github.com.evil.example/login", ["github.com"]).ok,
    false
  )
  assert.equal(
    v.pageAllowed("https://evilgithub.com/login", ["github.com"]).ok,
    false
  )
  assert.equal(
    v.pageAllowed("http://github.com/login", ["github.com"]).ok,
    false
  )
  assert.equal(v.pageAllowed("", ["github.com"]).ok, false)
})

test("TOTP matches the RFC 6238 test vectors", () => {
  const ascii = (s: string) => Buffer.from(s, "ascii")
  const k1 = ascii("12345678901234567890")
  const k256 = ascii("12345678901234567890123456789012")
  const k512 = ascii(
    "1234567890123456789012345678901234567890123456789012345678901234"
  )
  const cases: [number, string, string, string][] = [
    [59, "94287082", "46119246", "90693936"],
    [1111111109, "07081804", "68084774", "25091201"],
    [1234567890, "89005924", "91819424", "93441116"],
    [20000000000, "65353130", "77737706", "47863826"],
  ]
  for (const [t, sha1, sha256, sha512] of cases) {
    const step = Math.floor(t / 30)
    assert.equal(v.hotp(k1, step, 8, "SHA1"), sha1)
    assert.equal(v.hotp(k256, step, 8, "SHA256"), sha256)
    assert.equal(v.hotp(k512, step, 8, "SHA512"), sha512)
  }
})

test("TOTP seeds parse from base32 or an otpauth URI", () => {
  const seed = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ" // base32 of 12345678901234567890
  const parsed = v.parseTotp(seed)
  assert.ok(parsed)
  assert.equal(v.totpNow({ ...parsed, digits: 8 }, 59_000).code, "94287082")
  const uri = v.parseTotp(
    `otpauth://totp/GitHub:me?secret=${seed}&issuer=GitHub&digits=6&period=30`
  )
  assert.equal(uri?.digits, 6)
  assert.equal(v.parseTotp("not base32!"), null)
  assert.equal(v.parseTotp("otpauth://hotp/x?secret=" + seed), null)
})

test("each kind fills only its own fields", () => {
  const login = {
    kind: "login" as const,
    username: "me",
    password: "hunter2-long",
  }
  assert.deepEqual(v.valueFor(login, "password"), {
    ok: true,
    value: "hunter2-long",
  })
  assert.equal(v.valueFor(login, "code").ok, false)
  const text = { kind: "text" as const, value: "sk-test-123" }
  assert.equal(v.valueFor(text, "password").ok, false)
})

test("redaction hides raw and encoded values in any output", () => {
  const entries = v.redactionEntries("GITHUB", {
    kind: "login",
    username: "me",
    password: "p@ss word!42",
  })
  const b64 = Buffer.from("p@ss word!42").toString("base64").replace(/=+$/, "")
  const sample = `value="p@ss word!42" url=?pw=${encodeURIComponent("p@ss word!42")} b64=${b64}`
  const out = v.redact(sample, entries)
  assert.equal(out.hits, 3)
  assert.doesNotMatch(out.text, /p@ss/)
  assert.match(out.text, /\[secret:GITHUB\]/)
  assert.equal(v.redact("nothing here", entries).hits, 0)
})

test("very short values are not used as needles", () => {
  assert.deepEqual(
    v.redactionEntries("PIN", { kind: "text", value: "123" }),
    []
  )
})

test("stdin fill passes the value as one literal argument", async () => {
  const { execFileSync } = await import("node:child_process")
  const tools = (await import(
    new URL("./agent-tools.ts", import.meta.url).href
  )) as typeof import("./agent-tools")
  const cmd = tools.buildStdinFillCommand("@e12")
  assert.doesNotMatch(cmd, /hunter/)
  const shim = `scorci-ensure-browser(){ :; }; agent-browser(){ printf '[%s]' "$@"; }; `
  const script =
    shim +
    cmd.replace(
      "/usr/local/bin/scorci-ensure-browser",
      "scorci-ensure-browser"
    )
  const secret = "p'a\"ss $(whoami) `id` ;rm -rf ~"
  const out = execFileSync("bash", ["-c", script], {
    input: secret,
    encoding: "utf8",
  })
  assert.equal(out, `[--cdp][http://127.0.0.1:9222][fill][@e12][${secret}]`)
})

test("tool results are scrubbed through a wrapped McpServer.registerTool", async () => {
  const { McpServer } = await import("@modelcontextprotocol/server")
  const { z } = await import("zod")
  const entries = v.redactionEntries("GITHUB", {
    kind: "login",
    username: "me",
    password: "Sup3r-secret-pw!",
  })
  const server = new McpServer({ name: "t", version: "1" })
  const registerTool = server.registerTool.bind(server)
  server.registerTool = ((
    name: string,
    config: unknown,
    handler: (...args: unknown[]) => unknown
  ) =>
    (registerTool as (...a: unknown[]) => unknown)(
      name,
      config,
      async (...args: unknown[]) =>
        v.scrubToolResult(await handler(...args), entries)
    )) as unknown as typeof server.registerTool
  server.registerTool(
    "leak",
    { description: "x", inputSchema: z.object({ ref: z.string() }) },
    async ({ ref }) => ({
      content: [
        { type: "text" as const, text: `${ref} value=Sup3r-secret-pw!` },
        { type: "image" as const, data: "AAAA", mimeType: "image/png" },
      ],
    })
  )
  const tool = (
    server as unknown as {
      _registeredTools: Record<
        string,
        { executor: (a: unknown, c: unknown) => Promise<unknown> }
      >
    }
  )._registeredTools.leak
  const result = (await tool?.executor({ ref: "@e1" }, {})) as {
    content: { type: string; text?: string }[]
  }
  assert.equal(result.content[0]?.text, "@e1 value=[secret:GITHUB]")
  assert.equal(result.content[1]?.type, "image")
})
