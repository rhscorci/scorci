"use client"

import { Check, Copy } from "lucide-react"
import { useEffect, useState } from "react"
import {
  siClaude,
  siCursor,
  siGithubcopilot,
  siGooglegemini,
  siWindsurf,
} from "simple-icons"

import { Mosaic } from "@/components/scorci/mosaic"
import { BAY } from "@/components/scorci/scenes"
import type { McpClientGuide } from "@/lib/mcp-clients"

/** guide id → the id `scorci-cli connect` takes, where the CLI can set it up for you */
const CLI_ID: Record<string, string> = {
  "claude-code": "claude-code",
  "claude-desktop": "claude-desktop",
  codex: "codex",
  "chatgpt-desktop": "chatgpt",
  "gemini-cli": "gemini",
  cursor: "cursor",
  grok: "grok",
  vscode: "copilot",
  windsurf: "windsurf",
}

const ICON: Record<string, string> = {
  "claude-code": siClaude.path,
  "claude-desktop": siClaude.path,
  "gemini-cli": siGooglegemini.path,
  cursor: siCursor.path,
  vscode: siGithubcopilot.path,
  windsurf: siWindsurf.path,
}

function AppIcon({ id, name }: { id: string; name: string }) {
  const d = ICON[id]
  return (
    <span className="ks-dp-icon" aria-hidden>
      {d ? (
        <svg viewBox="0 0 24 24">
          <path d={d} fill="currentColor" />
        </svg>
      ) : (
        <b>{name.slice(0, 1)}</b>
      )}
    </span>
  )
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className="ks-dp-copy"
      data-done={done || undefined}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setDone(true)
          window.setTimeout(() => setDone(false), 1800)
        } catch {
          setDone(false)
        }
      }}
    >
      {done ? <Check aria-hidden /> : <Copy aria-hidden />}
      <span>{done ? "Copied" : label}</span>
    </button>
  )
}

/** Docs: pick your AI app on the left, its setup opens in a window over the bay on the right. */
export function DocsPicker({ guides }: { guides: McpClientGuide[] }) {
  const [id, setId] = useState(guides[0]?.id ?? "")
  const [file, setFile] = useState(0)

  // deep links (#cursor) open that app; the hash follows the choice
  useEffect(() => {
    const pick = () => {
      const h = window.location.hash.slice(1)
      if (guides.some((g) => g.id === h)) {
        setId(h)
        setFile(0)
      }
    }
    pick()
    window.addEventListener("hashchange", pick)
    return () => window.removeEventListener("hashchange", pick)
  }, [guides])

  const choose = (next: string) => {
    setId(next)
    setFile(0)
    window.history.replaceState(null, "", `#${next}`)
  }

  const g = guides.find((x) => x.id === id) ?? guides[0]
  if (!g) return null
  const cli = CLI_ID[g.id]
  const snip = g.snippets[Math.min(file, g.snippets.length - 1)]

  return (
    <div className="ks-dp">
      <nav className="ks-dp-list" aria-label="AI apps">
        <p className="ks-dp-cap">Your AI app</p>
        <ul role="tablist" aria-orientation="vertical">
          {guides.map((x) => (
            <li key={x.id}>
              <button
                type="button"
                role="tab"
                id={`tab-${x.id}`}
                aria-selected={x.id === g.id}
                aria-controls="ks-dp-panel"
                className="ks-dp-app"
                onClick={() => choose(x.id)}
              >
                <AppIcon id={x.id} name={x.name} />
                <span className="ks-dp-name">{x.name}</span>
                <span className="ks-dp-lab">{x.lab}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <div className="ks-dp-stage">
        <Mosaic scene={BAY} className="ks-dp-art" focusX={0.55} focusY={0.5} />
        <article
          id="ks-dp-panel"
          role="tabpanel"
          aria-labelledby={`tab-${g.id}`}
          className="ks-dp-window"
          key={g.id}
        >
          <header className="ks-dp-bar">
            <span className="ks-dp-dots" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            <span>{g.name}</span>
            <a href={g.docsUrl} target="_blank" rel="noopener noreferrer">
              {g.lab} docs
            </a>
          </header>

          <div className="ks-dp-body">
            <div className="ks-dp-head">
              <AppIcon id={g.id} name={g.name} />
              <div>
                <h2>{g.name}</h2>
                <p>{g.summary}</p>
              </div>
            </div>

            {cli ? (
              <div className="ks-dp-fast">
                <span>Fastest</span>
                <code>npx scorci-cli connect {cli}</code>
                <CopyButton
                  text={`npx scorci-cli connect ${cli}`}
                  label="Copy"
                />
              </div>
            ) : null}

            <ol className="ks-dp-steps">
              {g.steps.map((s, i) => (
                <li key={s} style={{ ["--i" as string]: i }}>
                  {s}
                </li>
              ))}
            </ol>

            {snip ? (
              <div className="ks-dp-code">
                <div className="ks-dp-code-bar">
                  <div role="tablist" aria-label="Files">
                    {g.snippets.map((s, i) => (
                      <button
                        key={s.filename}
                        type="button"
                        role="tab"
                        aria-selected={s === snip}
                        onClick={() => setFile(i)}
                      >
                        {s.filename}
                      </button>
                    ))}
                  </div>
                  <CopyButton text={snip.code} label="Copy" />
                </div>
                <pre>
                  <code>{snip.code}</code>
                </pre>
              </div>
            ) : null}
          </div>
        </article>
      </div>

      <p className="ks-dp-note">
        Sign-in is OAuth: your app opens a browser page, you approve once, and
        no API key is pasted anywhere. Metadata lives at{" "}
        <code>/.well-known/oauth-protected-resource</code>. Apps that connect
        from their own cloud (Claude Desktop connectors, ChatGPT on the web)
        reach the address above over public HTTPS.
      </p>
    </div>
  )
}
