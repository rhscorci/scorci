import "server-only"

import { createHmac, timingSafeEqual } from "node:crypto"
import { readFile } from "node:fs/promises"

import { eq } from "drizzle-orm"
import {
  createPublicClient,
  defineChain,
  getAddress,
  http,
  isAddress,
  parseAbi,
  verifyMessage,
} from "viem"

import { holderMessage } from "@/lib/holder"
import { TOKEN_CONTRACT_ADDRESS } from "@/lib/token"
import { db } from "@/server/db"
import { holderWallet } from "@/server/db/schema"
import { env } from "@/server/env"

/* The holder unlock: a user signs one message to link a wallet, and while that wallet holds at least
 * HOLDER_MIN_TOKENS of the site token they get the Personal plan. The balance is read from the chain and
 * cached for a few minutes, so a sale shows up on the next check. */

const CHALLENGE_TTL_MS = 10 * 60_000
const BALANCE_TTL_MS = 5 * 60_000
const STALE_LIMIT_MS = 24 * 60 * 60_000
const ADDRESS = /^0x[0-9a-fA-F]{40}$/

const chain = defineChain({
  id: 4663,
  name: "Robinhood Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [env.HOLDER_RPC_URL] } },
})
const client = createPublicClient({
  chain,
  transport: http(env.HOLDER_RPC_URL, { timeout: 6_000, retryCount: 1 }),
})
const ERC20 = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
])

/** The token address: the file the admin panel writes, else the built-in one. */
export async function tokenAddress(): Promise<`0x${string}` | null> {
  try {
    const parsed = JSON.parse(await readFile(env.TOKEN_FILE, "utf8")) as {
      ca?: unknown
    }
    if (typeof parsed.ca === "string" && ADDRESS.test(parsed.ca))
      return getAddress(parsed.ca)
  } catch {
    // no file yet
  }
  return ADDRESS.test(TOKEN_CONTRACT_ADDRESS)
    ? getAddress(TOKEN_CONTRACT_ADDRESS)
    : null
}

let tokenMeta: { ca: string; decimals: number; symbol: string } | null = null
async function meta(ca: `0x${string}`) {
  if (tokenMeta?.ca === ca) return tokenMeta
  const [decimals, symbol] = await Promise.all([
    client.readContract({ address: ca, abi: ERC20, functionName: "decimals" }),
    client.readContract({ address: ca, abi: ERC20, functionName: "symbol" }),
  ])
  tokenMeta = { ca, decimals: Number(decimals), symbol }
  return tokenMeta
}

async function threshold(ca: `0x${string}`): Promise<bigint> {
  const { decimals } = await meta(ca)
  return BigInt(env.HOLDER_MIN_TOKENS) * BigInt(10) ** BigInt(decimals)
}

const sign = (data: string) =>
  createHmac("sha256", env.BETTER_AUTH_SECRET)
    .update("holder-challenge:" + data)
    .digest("hex")
    .slice(0, 32)

export function holderChallenge(userId: string) {
  const issuedAt = new Date().toISOString()
  return {
    message: holderMessage(userId, issuedAt, sign(userId + "|" + issuedAt)),
  }
}

function checkMessage(userId: string, message: string): boolean {
  const issued = /^Issued: (.+)$/m.exec(message)?.[1]
  const nonce = /^Nonce: ([0-9a-f]{32})$/m.exec(message)?.[1]
  if (!issued || !nonce) return false
  const at = Date.parse(issued)
  if (
    !Number.isFinite(at) ||
    Date.now() - at > CHALLENGE_TTL_MS ||
    at - Date.now() > 60_000
  )
    return false
  if (message !== holderMessage(userId, issued, nonce)) return false
  const want = Buffer.from(sign(userId + "|" + issued))
  const got = Buffer.from(nonce)
  return want.length === got.length && timingSafeEqual(want, got)
}

async function readBalance(
  ca: `0x${string}`,
  address: `0x${string}`
): Promise<bigint> {
  return client.readContract({
    address: ca,
    abi: ERC20,
    functionName: "balanceOf",
    args: [address],
  })
}

export type HolderStatus = {
  token: { address: string; symbol: string; decimals: number } | null
  minTokens: number
  wallet: { address: string; balance: string; checkedAt: string } | null
  eligible: boolean
}

export class HolderError extends Error {
  constructor(
    public code:
      | "token_not_set"
      | "bad_signature"
      | "expired"
      | "wallet_taken"
      | "chain_unavailable",
    message: string
  ) {
    super(message)
  }
}

export async function linkWallet(
  userId: string,
  address: string,
  message: string,
  signature: string
): Promise<HolderStatus> {
  const ca = await tokenAddress()
  if (!ca)
    throw new HolderError(
      "token_not_set",
      "The token address is not posted yet."
    )
  if (!isAddress(address))
    throw new HolderError("bad_signature", "That is not a wallet address.")
  if (!checkMessage(userId, message))
    throw new HolderError(
      "expired",
      "This sign-in message is no longer valid. Connect the wallet again."
    )
  const wallet = getAddress(address)
  const ok = await verifyMessage({
    address: wallet,
    message,
    signature: signature as `0x${string}`,
  }).catch(() => false)
  if (!ok)
    throw new HolderError(
      "bad_signature",
      "The signature does not match this wallet."
    )
  const [taken] = await db
    .select({ userId: holderWallet.userId })
    .from(holderWallet)
    .where(eq(holderWallet.address, wallet))
    .limit(1)
  if (taken && taken.userId !== userId)
    throw new HolderError(
      "wallet_taken",
      "This wallet is already linked to another Scorci account."
    )
  let balance: bigint
  try {
    balance = await readBalance(ca, wallet)
  } catch {
    throw new HolderError(
      "chain_unavailable",
      "Could not read the balance from the chain. Try again in a minute."
    )
  }
  const now = new Date()
  await db
    .insert(holderWallet)
    .values({
      userId,
      address: wallet,
      balance: balance.toString(),
      checkedAt: now,
      verifiedAt: now,
    })
    .onConflictDoUpdate({
      target: holderWallet.userId,
      set: {
        address: wallet,
        balance: balance.toString(),
        checkedAt: now,
        verifiedAt: now,
      },
    })
  return holderStatus(userId)
}

export async function unlinkWallet(userId: string): Promise<HolderStatus> {
  await db.delete(holderWallet).where(eq(holderWallet.userId, userId))
  return holderStatus(userId)
}

/** Refreshes the stored balance when it is older than the cache window (or when forced). */
async function freshRow(userId: string, force = false) {
  const [row] = await db
    .select()
    .from(holderWallet)
    .where(eq(holderWallet.userId, userId))
    .limit(1)
  if (!row) return null
  if (!force && Date.now() - row.checkedAt.getTime() < BALANCE_TTL_MS)
    return row
  const ca = await tokenAddress()
  if (!ca) return row
  try {
    const balance = (await readBalance(ca, getAddress(row.address))).toString()
    const checkedAt = new Date()
    await db
      .update(holderWallet)
      .set({ balance, checkedAt })
      .where(eq(holderWallet.userId, userId))
    return { ...row, balance, checkedAt }
  } catch {
    return row
  }
}

/** True while the linked wallet holds enough. A balance that could not be re-read for a day stops counting. */
export async function isHolder(userId: string): Promise<boolean> {
  const row = await freshRow(userId)
  if (!row) return false
  if (Date.now() - row.checkedAt.getTime() > STALE_LIMIT_MS) return false
  const ca = await tokenAddress()
  if (!ca) return false
  try {
    return BigInt(row.balance) >= (await threshold(ca))
  } catch {
    return false
  }
}

export async function holderStatus(
  userId: string,
  force = false
): Promise<HolderStatus> {
  const ca = await tokenAddress()
  let token: HolderStatus["token"] = null
  if (ca) {
    try {
      const m = await meta(ca)
      token = { address: ca, symbol: m.symbol, decimals: m.decimals }
    } catch {
      token = { address: ca, symbol: "SCRC", decimals: 18 }
    }
  }
  const row = await freshRow(userId, force)
  let eligible = false
  if (row && token && Date.now() - row.checkedAt.getTime() <= STALE_LIMIT_MS) {
    eligible =
      BigInt(row.balance) >=
      BigInt(env.HOLDER_MIN_TOKENS) * BigInt(10) ** BigInt(token.decimals)
  }
  return {
    token,
    minTokens: env.HOLDER_MIN_TOKENS,
    wallet: row
      ? {
          address: row.address,
          balance: row.balance,
          checkedAt: row.checkedAt.toISOString(),
        }
      : null,
    eligible,
  }
}
