import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from "node:crypto"

/*
 * Authenticated encryption for values the server must keep but never show
 * back: notification tokens today, vault secrets next. AES-256-GCM with a key
 * derived from the server secret, so a database dump alone reveals nothing.
 * Format: v1.<iv>.<tag>.<ciphertext>, all base64url.
 */

const VERSION = "v1"

export function deriveBoxKey(serverSecret: string, purpose: string): Buffer {
  if (!serverSecret) throw new Error("secret-box: server secret is empty")
  return Buffer.from(
    hkdfSync("sha256", serverSecret, "scorci.secret-box", purpose, 32)
  )
}

export function seal(key: Buffer, plaintext: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", key, iv)
  const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()])
  const tag = cipher.getAuthTag()
  return [VERSION, iv, tag, body]
    .map((part) =>
      typeof part === "string" ? part : part.toString("base64url")
    )
    .join(".")
}

export function open(key: Buffer, sealed: string): string {
  const [version, iv, tag, body] = sealed.split(".")
  if (version !== VERSION || !iv || !tag || body === undefined) {
    throw new Error("secret-box: unknown format")
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(iv, "base64url")
  )
  decipher.setAuthTag(Buffer.from(tag, "base64url"))
  return Buffer.concat([
    decipher.update(Buffer.from(body, "base64url")),
    decipher.final(),
  ]).toString("utf8")
}
