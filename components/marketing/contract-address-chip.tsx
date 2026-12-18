"use client"

import { useEffect, useState } from "react"

import { BRAND } from "@/lib/brand"
import { TOKEN_CONTRACT_ADDRESS } from "@/lib/token"

function shortContractAddress(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-5)}`
}

export function ContractAddressChip({
  full = false,
  hideEmpty = false,
  className = "",
}: {
  full?: boolean
  hideEmpty?: boolean
  className?: string
}) {
  const [copied, setCopied] = useState(false)
  const [ca, setCa] = useState(TOKEN_CONTRACT_ADDRESS)

  useEffect(() => {
    let live = true
    fetch("/token.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { ca?: string | null } | null) => {
        if (live && j?.ca) setCa(j.ca)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  async function copy() {
    if (!ca) return
    try {
      await navigator.clipboard.writeText(ca)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  if (!ca && hideEmpty) return null

  return (
    <div className={`pp-ca ${className}`}>
      <span className="pp-ca-label">CA</span>
      {ca ? (
        <>
          <span className="pp-ca-value">
            {full ? (
              <span className="pp-ca-full">{ca}</span>
            ) : (
              <>
                <span className="pp-ca-short">{shortContractAddress(ca)}</span>
                <span className="pp-ca-long">{ca}</span>
              </>
            )}
          </span>
          <button
            type="button"
            onClick={copy}
            aria-label={copied ? "Copied" : "Copy contract address"}
            className="pp-ca-copy"
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </>
      ) : (
        <span className="pp-ca-empty">
          {BRAND.ticker} address posts here at launch
        </span>
      )}
    </div>
  )
}
