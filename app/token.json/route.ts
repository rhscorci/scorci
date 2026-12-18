import { readFile } from "node:fs/promises"

import { TOKEN_CONTRACT_ADDRESS } from "@/lib/token"

export const dynamic = "force-dynamic"

// The launch panel writes {ca, symbol} to this file over SSH, so the address shows without a redeploy.
const TOKEN_FILE = process.env.TOKEN_FILE || "/etc/scorci/token.json"
const ADDRESS = /^0x[0-9a-fA-F]{40}$/

export async function GET() {
  let ca = TOKEN_CONTRACT_ADDRESS
  try {
    const parsed: unknown = JSON.parse(await readFile(TOKEN_FILE, "utf8"))
    const fromFile = (parsed as { ca?: unknown })?.ca
    if (typeof fromFile === "string" && ADDRESS.test(fromFile)) ca = fromFile
  } catch {
    // No file yet: fall back to the built-in address (empty before launch).
  }
  return Response.json(
    { ca: ca || null },
    { headers: { "cache-control": "no-store" } }
  )
}
