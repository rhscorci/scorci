"use client"

import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"

type Status = {
  token: { address: string; symbol: string; decimals: number } | null
  minTokens: number
  wallet: { address: string; balance: string; checkedAt: string } | null
  eligible: boolean
}

type Eip1193 = { request: (args: { method: string; params?: unknown[] }) => Promise<unknown> }

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`
const whole = (raw: string, decimals: number) => {
  try {
    return Number(BigInt(raw) / BigInt(10) ** BigInt(decimals))
  } catch {
    return 0
  }
}
const num = (n: number) => n.toLocaleString("en-US")

async function api(path: string, init?: RequestInit): Promise<Status> {
  const r = await fetch("/api/holder" + path, { credentials: "include", headers: { "content-type": "application/json" }, ...init })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error((j as { message?: string }).message || "Something went wrong. Try again.")
  return j as Status
}

/** Settings card: link a wallet that holds $SCRC to unlock the Personal plan. */
export function HolderCard() {
  const [s, setS] = useState<Status | null>(null)
  const [busy, setBusy] = useState<"" | "link" | "check" | "unlink">("")

  const load = useCallback(() => api("").then(setS).catch(() => setS(null)), [])
  useEffect(() => {
    load()
  }, [load])

  async function link() {
    const eth = (window as unknown as { ethereum?: Eip1193 }).ethereum
    if (!eth) {
      toast.error("No wallet found in this browser. Install MetaMask or Rabby, then try again.")
      return
    }
    setBusy("link")
    try {
      const [address] = (await eth.request({ method: "eth_requestAccounts" })) as string[]
      if (!address) throw new Error("No account was shared from the wallet.")
      const r = await fetch("/api/holder/challenge", { method: "POST", credentials: "include" })
      const { message } = (await r.json()) as { message: string }
      const signature = (await eth.request({ method: "personal_sign", params: [message, address] })) as string
      const next = await api("/link", { method: "POST", body: JSON.stringify({ address, message, signature }) })
      setS(next)
      toast.success(next.eligible ? "Wallet linked. Personal is unlocked." : "Wallet linked.")
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e)
      toast.error(/reject|denied|cancel/i.test(m) ? "Signing was cancelled." : m)
    } finally {
      setBusy("")
    }
  }

  async function check() {
    setBusy("check")
    try {
      setS(await api("/refresh", { method: "POST" }))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not check the balance.")
    } finally {
      setBusy("")
    }
  }

  async function unlink() {
    setBusy("unlink")
    try {
      setS(await api("", { method: "DELETE" }))
      toast.success("Wallet unlinked.")
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not unlink.")
    } finally {
      setBusy("")
    }
  }

  const sym = s?.token?.symbol ?? "SCRC"
  const held = s?.wallet && s.token ? whole(s.wallet.balance, s.token.decimals) : 0
  const min = s?.minTokens ?? 10_000_000
  const short_ = Math.max(0, min - held)

  return (
    <div>
      <h2 className="mb-3 text-sm font-semibold">Hold ${sym}</h2>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Hold {num(min)} ${sym} in a linked wallet and this account gets the Personal plan: unlimited tool calls a day
            (Free has 300) and 10 checkpoints (Free has 3). Linking is one signed message. It sends no transaction and
            costs nothing.
          </p>

          {s === null ? (
            <div className="text-sm text-muted-foreground">Loading…</div>
          ) : !s.token ? (
            <div className="text-sm text-muted-foreground">The token address is not posted yet.</div>
          ) : s.wallet ? (
            <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Wallet</dt>
              <dd className="font-mono">{short(s.wallet.address)}</dd>
              <dt className="text-muted-foreground">Balance</dt>
              <dd className="font-mono tabular-nums">
                {num(held)} ${sym}
              </dd>
              <dt className="text-muted-foreground">Plan</dt>
              <dd>
                {s.eligible ? (
                  <Badge>Personal unlocked</Badge>
                ) : (
                  <span className="text-muted-foreground">
                    Free. Hold {num(short_)} more ${sym} to unlock Personal.
                  </span>
                )}
              </dd>
              <dt className="text-muted-foreground">Checked</dt>
              <dd className="text-muted-foreground">
                {new Date(s.wallet.checkedAt).toLocaleString()} · rechecked every few minutes
              </dd>
            </dl>
          ) : null}
        </CardContent>
        {s?.token ? (
          <CardFooter className="flex flex-wrap gap-2">
            <Button onClick={link} disabled={!!busy}>
              {busy === "link" ? <Spinner /> : null}
              {s.wallet ? "Link a different wallet" : "Connect wallet"}
            </Button>
            {s.wallet ? (
              <>
                <Button variant="outline" onClick={check} disabled={!!busy}>
                  {busy === "check" ? <Spinner /> : null}
                  Check balance now
                </Button>
                <Button variant="ghost" onClick={unlink} disabled={!!busy}>
                  {busy === "unlink" ? <Spinner /> : null}
                  Unlink
                </Button>
              </>
            ) : null}
          </CardFooter>
        ) : null}
      </Card>
    </div>
  )
}
