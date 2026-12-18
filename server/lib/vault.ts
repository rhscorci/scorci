import { createHmac } from "node:crypto"

/*
 * Secret vault, pure part. The agent only ever sees a secret's name; the
 * server fills the value into the page itself, and only on the sites the
 * owner allowed. Values found in any tool output are replaced by a marker.
 */

export const SECRET_KINDS = ["login", "totp", "text"] as const
export type SecretKind = (typeof SECRET_KINDS)[number]
export const MAX_SECRETS = 50

export type SecretValue =
  | { kind: "login"; username: string; password: string }
  | {
      kind: "totp"
      seed: string
      digits: number
      period: number
      algorithm: "SHA1" | "SHA256" | "SHA512"
    }
  | { kind: "text"; value: string }

export function isSecretKind(value: string): value is SecretKind {
  return (SECRET_KINDS as readonly string[]).includes(value)
}

export function checkSecretName(
  raw: string
): { ok: true; name: string } | { ok: false; message: string } {
  const name = raw
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_")
  if (!/^[A-Z][A-Z0-9_]{1,47}$/.test(name)) {
    return {
      ok: false,
      message:
        "Name uses letters, numbers and _ and starts with a letter, for example GITHUB.",
    }
  }
  return { ok: true, name }
}

/** "github.com", "https://app.github.com/login" or "*.github.com" → "github.com". */
export function normalizeHost(raw: string): string | null {
  let value = raw.trim().toLowerCase()
  if (!value) return null
  value = value.replace(/^\*\./, "")
  try {
    const url = new URL(value.includes("://") ? value : `https://${value}`)
    const host = url.hostname.replace(/\.$/, "")
    if (!host.includes(".") || /[^a-z0-9.-]/.test(host)) return null
    return host
  } catch {
    return null
  }
}

export function checkHosts(
  raw: string[]
): { ok: true; hosts: string[] } | { ok: false; message: string } {
  const hosts = [
    ...new Set(raw.map(normalizeHost).filter((h): h is string => h !== null)),
  ]
  if (hosts.length === 0) {
    return {
      ok: false,
      message: "Add at least one site, for example github.com.",
    }
  }
  if (hosts.length > 10)
    return { ok: false, message: "Up to 10 sites per secret." }
  return { ok: true, hosts }
}

/** The page must be https and on an allowed host or one of its subdomains. */
export function pageAllowed(
  pageUrl: string,
  hosts: string[]
): { ok: true; host: string } | { ok: false; host: string | null } {
  try {
    const url = new URL(pageUrl)
    const host = url.hostname.toLowerCase()
    if (url.protocol !== "https:") return { ok: false, host }
    const match = hosts.some((h) => host === h || host.endsWith(`.${h}`))
    return match ? { ok: true, host } : { ok: false, host }
  } catch {
    return { ok: false, host: null }
  }
}

/* ---------- TOTP (RFC 6238) ---------- */

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"

export function base32Decode(input: string): Buffer | null {
  const clean = input.toUpperCase().replace(/[\s=-]/g, "")
  if (!clean || /[^A-Z2-7]/.test(clean)) return null
  let bits = 0
  let value = 0
  const out: number[] = []
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch)
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

/** Accepts a base32 seed or an otpauth://totp/… URI from a QR code. */
export function parseTotp(
  raw: string
): Extract<SecretValue, { kind: "totp" }> | null {
  const input = raw.trim()
  let seed = input
  let digits = 6
  let period = 30
  let algorithm: "SHA1" | "SHA256" | "SHA512" = "SHA1"
  if (input.toLowerCase().startsWith("otpauth://")) {
    try {
      const url = new URL(input)
      if (url.host.toLowerCase() !== "totp") return null
      seed = url.searchParams.get("secret") ?? ""
      digits = Number(url.searchParams.get("digits") ?? 6)
      period = Number(url.searchParams.get("period") ?? 30)
      const algo = (url.searchParams.get("algorithm") ?? "SHA1").toUpperCase()
      if (algo !== "SHA1" && algo !== "SHA256" && algo !== "SHA512") return null
      algorithm = algo
    } catch {
      return null
    }
  }
  const key = base32Decode(seed)
  if (!key || key.length < 10) return null
  if (
    ![6, 7, 8].includes(digits) ||
    !Number.isInteger(period) ||
    period < 15 ||
    period > 120
  )
    return null
  return {
    kind: "totp",
    seed: seed.toUpperCase().replace(/[\s=-]/g, ""),
    digits,
    period,
    algorithm,
  }
}

export function hotp(
  key: Buffer,
  counter: number,
  digits: number,
  algorithm: string
): string {
  const msg = Buffer.alloc(8)
  msg.writeBigUInt64BE(BigInt(counter))
  const mac = createHmac(algorithm.toLowerCase(), key).update(msg).digest()
  const offset = (mac[mac.length - 1] ?? 0) & 0x0f
  const code = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits
  return String(code).padStart(digits, "0")
}

export function totpNow(
  secret: Extract<SecretValue, { kind: "totp" }>,
  nowMs = Date.now()
): { code: string; secondsLeft: number } {
  const key = base32Decode(secret.seed) ?? Buffer.alloc(0)
  const step = Math.floor(nowMs / 1000 / secret.period)
  const secondsLeft = secret.period - (Math.floor(nowMs / 1000) % secret.period)
  return { code: hotp(key, step, secret.digits, secret.algorithm), secondsLeft }
}

/* ---------- What gets filled ---------- */

export type FillField = "username" | "password" | "code" | "value"

export function valueFor(
  secret: SecretValue,
  field: FillField,
  nowMs = Date.now()
): { ok: true; value: string } | { ok: false; message: string } {
  switch (secret.kind) {
    case "login":
      if (field === "username") return { ok: true, value: secret.username }
      if (field === "password") return { ok: true, value: secret.password }
      return {
        ok: false,
        message: "A login secret fills field 'username' or 'password'.",
      }
    case "totp": {
      if (field !== "code")
        return { ok: false, message: "A 2FA secret fills field 'code'." }
      const { code, secondsLeft } = totpNow(secret, nowMs)
      // Too close to rollover: the site may see the next window. Use the next code.
      if (secondsLeft < 3)
        return { ok: true, value: totpNow(secret, nowMs + 3000).code }
      return { ok: true, value: code }
    }
    case "text":
      if (field !== "value")
        return { ok: false, message: "A text secret fills field 'value'." }
      return { ok: true, value: secret.value }
  }
}

/* ---------- Redaction ---------- */

export type RedactionEntry = { name: string; needle: string }

/** Every literal that must never leave the server, with a few common encodings. */
export function redactionEntries(
  name: string,
  secret: SecretValue
): RedactionEntry[] {
  const raw: string[] = []
  if (secret.kind === "login") raw.push(secret.password)
  if (secret.kind === "text") raw.push(secret.value)
  if (secret.kind === "totp") raw.push(secret.seed)
  const entries: RedactionEntry[] = []
  for (const value of raw) {
    if (value.length < 4) continue
    for (const needle of new Set([
      value,
      Buffer.from(value, "utf8").toString("base64").replace(/=+$/, ""),
      encodeURIComponent(value),
      JSON.stringify(value).slice(1, -1),
    ])) {
      if (needle.length >= 4) entries.push({ name, needle })
    }
  }
  // Longest first so a value inside another value is replaced cleanly.
  return entries.sort((a, b) => b.needle.length - a.needle.length)
}

export function redact(
  text: string,
  entries: RedactionEntry[]
): { text: string; hits: number } {
  let out = text
  let hits = 0
  for (const { name, needle } of entries) {
    if (!out.includes(needle)) continue
    const parts = out.split(needle)
    hits += parts.length - 1
    out = parts.join(`[secret:${name}]`)
  }
  return { text: out, hits }
}

/** Scrub every text part of an MCP tool result; other parts pass through. */
export function scrubToolResult<R>(result: R, entries: RedactionEntry[]): R {
  if (
    entries.length === 0 ||
    !result ||
    typeof result !== "object" ||
    !("content" in result)
  )
    return result
  const content = (result as { content: unknown }).content
  if (!Array.isArray(content)) return result
  const next = content.map((item: unknown) => {
    if (
      item &&
      typeof item === "object" &&
      "type" in item &&
      item.type === "text" &&
      "text" in item &&
      typeof item.text === "string"
    ) {
      return { ...item, text: redact(item.text, entries).text }
    }
    return item
  })
  return { ...result, content: next }
}
