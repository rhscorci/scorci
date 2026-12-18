import "server-only"

import { randomUUID } from "node:crypto"
import { and, asc, eq, sql } from "drizzle-orm"

import { db } from "@/server/db"
import { vaultSecret } from "@/server/db/schema"
import { env } from "@/server/env"
import { deriveBoxKey, open, seal } from "@/server/lib/secret-box"
import {
  MAX_SECRETS,
  type RedactionEntry,
  type SecretKind,
  type SecretValue,
  checkHosts,
  checkSecretName,
  parseTotp,
  redactionEntries,
} from "@/server/lib/vault"

function key() {
  return deriveBoxKey(env.BETTER_AUTH_SECRET, "vault-secret")
}

export type SecretDto = {
  id: string
  name: string
  kind: SecretKind
  hosts: string[]
  hint: string | null
  useCount: number
  lastUsedAt: string | null
  lastUsedHost: string | null
  createdAt: string
}

type Row = typeof vaultSecret.$inferSelect

function toDto(row: Row): SecretDto {
  return {
    id: row.id,
    name: row.name,
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- only checked kinds are inserted
    kind: row.kind as SecretKind,
    hosts: row.hosts.split(",").filter(Boolean),
    hint: row.hint,
    useCount: row.useCount,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    lastUsedHost: row.lastUsedHost,
    createdAt: row.createdAt.toISOString(),
  }
}

export async function listSecrets(userId: string): Promise<SecretDto[]> {
  const rows = await db
    .select()
    .from(vaultSecret)
    .where(eq(vaultSecret.userId, userId))
    .orderBy(asc(vaultSecret.name))
  return rows.map(toDto)
}

export type SecretInput = {
  name: string
  kind: SecretKind
  hosts: string[]
  username?: string
  password?: string
  totp?: string
  value?: string
}

type Built =
  | { ok: true; value: SecretValue; hint: string | null }
  | { ok: false; message: string }

function buildValue(input: SecretInput): Built {
  switch (input.kind) {
    case "login": {
      const username = (input.username ?? "").trim()
      const password = input.password ?? ""
      if (!password) return { ok: false, message: "Enter the password." }
      if (password.length > 512 || username.length > 256)
        return { ok: false, message: "That value is too long." }
      return {
        ok: true,
        value: { kind: "login", username, password },
        hint: username || null,
      }
    }
    case "totp": {
      const parsed = parseTotp(input.totp ?? "")
      if (!parsed) {
        return {
          ok: false,
          message:
            "Paste the setup key (base32) or the otpauth:// link from the site's 2FA QR code.",
        }
      }
      return { ok: true, value: parsed, hint: `${parsed.digits}-digit code` }
    }
    case "text": {
      const value = input.value ?? ""
      if (!value) return { ok: false, message: "Enter the value." }
      if (value.length > 4096)
        return { ok: false, message: "That value is too long." }
      return { ok: true, value: { kind: "text", value }, hint: null }
    }
  }
}

export type SecretResult =
  | { ok: true; secret: SecretDto }
  | { ok: false; status: 400 | 404 | 409; message: string }

export async function createSecret(
  userId: string,
  input: SecretInput
): Promise<SecretResult> {
  const name = checkSecretName(input.name)
  if (!name.ok) return { ok: false, status: 400, message: name.message }
  const hosts = checkHosts(input.hosts)
  if (!hosts.ok) return { ok: false, status: 400, message: hosts.message }
  const built = buildValue(input)
  if (!built.ok) return { ok: false, status: 400, message: built.message }
  const [{ count } = { count: 0 }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(vaultSecret)
    .where(eq(vaultSecret.userId, userId))
  if (count >= MAX_SECRETS)
    return {
      ok: false,
      status: 409,
      message: `You can keep up to ${MAX_SECRETS} secrets.`,
    }
  const [row] = await db
    .insert(vaultSecret)
    .values({
      id: randomUUID(),
      userId,
      name: name.name,
      kind: input.kind,
      hosts: hosts.hosts.join(","),
      sealedValue: seal(key(), JSON.stringify(built.value)),
      hint: built.hint,
    })
    .onConflictDoNothing()
    .returning()
  if (!row)
    return {
      ok: false,
      status: 409,
      message: `A secret named ${name.name} already exists.`,
    }
  return { ok: true, secret: toDto(row) }
}

export async function updateSecret(
  userId: string,
  id: string,
  patch: { hosts?: string[] } & Partial<
    Omit<SecretInput, "name" | "kind" | "hosts">
  >
): Promise<SecretResult> {
  const [current] = await db
    .select()
    .from(vaultSecret)
    .where(and(eq(vaultSecret.id, id), eq(vaultSecret.userId, userId)))
    .limit(1)
  if (!current) return { ok: false, status: 404, message: "Secret not found." }
  const set: Partial<typeof vaultSecret.$inferInsert> = {}
  if (patch.hosts) {
    const hosts = checkHosts(patch.hosts)
    if (!hosts.ok) return { ok: false, status: 400, message: hosts.message }
    set.hosts = hosts.hosts.join(",")
  }
  const replacing =
    patch.password !== undefined ||
    patch.totp !== undefined ||
    patch.value !== undefined
  if (replacing) {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- kind was checked on insert
    const built = buildValue({
      name: current.name,
      kind: current.kind as SecretKind,
      hosts: [],
      ...patch,
    })
    if (!built.ok) return { ok: false, status: 400, message: built.message }
    set.sealedValue = seal(key(), JSON.stringify(built.value))
    set.hint = built.hint
  }
  const [row] = await db
    .update(vaultSecret)
    .set(set)
    .where(eq(vaultSecret.id, current.id))
    .returning()
  return row
    ? { ok: true, secret: toDto(row) }
    : { ok: false, status: 404, message: "Secret not found." }
}

export async function deleteSecret(
  userId: string,
  id: string
): Promise<boolean> {
  const rows = await db
    .delete(vaultSecret)
    .where(and(eq(vaultSecret.id, id), eq(vaultSecret.userId, userId)))
    .returning({ id: vaultSecret.id })
  return rows.length > 0
}

function openValue(row: Row): SecretValue | null {
  try {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- sealed by createSecret from a built value
    return JSON.parse(open(key(), row.sealedValue)) as SecretValue
  } catch {
    return null
  }
}

export async function loadSecret(
  userId: string,
  rawName: string
): Promise<{ secret: SecretDto; value: SecretValue } | null> {
  const name = checkSecretName(rawName)
  if (!name.ok) return null
  const [row] = await db
    .select()
    .from(vaultSecret)
    .where(and(eq(vaultSecret.userId, userId), eq(vaultSecret.name, name.name)))
    .limit(1)
  if (!row) return null
  const value = openValue(row)
  return value ? { secret: toDto(row), value } : null
}

export async function markSecretUsed(id: string, host: string): Promise<void> {
  await db
    .update(vaultSecret)
    .set({
      useCount: sql`${vaultSecret.useCount} + 1`,
      lastUsedAt: new Date(),
      lastUsedHost: host,
    })
    .where(eq(vaultSecret.id, id))
}

/** Every value of this user that must be scrubbed from tool output. */
export async function redactionFor(userId: string): Promise<RedactionEntry[]> {
  const rows = await db
    .select()
    .from(vaultSecret)
    .where(eq(vaultSecret.userId, userId))
  return rows
    .flatMap((row) => {
      const value = openValue(row)
      return value ? redactionEntries(row.name, value) : []
    })
    .sort((a, b) => b.needle.length - a.needle.length)
}
