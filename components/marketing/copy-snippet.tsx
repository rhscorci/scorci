"use client"

import { Check, Copy } from "lucide-react"
import { useState } from "react"

export function CopySnippet({
  filename,
  code,
}: {
  filename: string
  code: string
}) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="pp-snippet">
      <div className="pp-snippet-head">
        <span className="pp-snippet-name">{filename}</span>
        <button
          type="button"
          onClick={copy}
          className="pp-copy"
          data-copied={copied ? "true" : undefined}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  )
}
