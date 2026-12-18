"use client"

import { Download, FileText, Folder, Upload } from "lucide-react"
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react"

import { api } from "@/lib/eden"

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--red)]"

const FOLDERS = [
  {
    id: "~/Downloads",
    label: "downloads",
    note: "What the agent's browser saved",
  },
  { id: "~/Inbox", label: "inbox", note: "What you uploaded for the agent" },
] as const

type Entry = {
  name: string
  kind: "file" | "dir" | "link"
  size: number
  modifiedAt: string
}

const MAX_BYTES = 8 * 1024 * 1024

function bytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

function messageOf(error: unknown, fallback: string): string {
  if (error && typeof error === "object" && "value" in error) {
    const value = (error as { value: unknown }).value
    if (value && typeof value === "object" && "message" in value)
      return String((value as { message: unknown }).message)
  }
  return fallback
}

/**
 * Move files between your computer and the desktop: drop files into the
 * agent's ~/Inbox, take what it downloaded from ~/Downloads.
 */
export function FilesPanel({ running }: { running: boolean }) {
  const [folder, setFolder] =
    useState<(typeof FOLDERS)[number]["id"]>("~/Downloads")
  // null = loading, undefined = could not load
  const [entries, setEntries] = useState<Entry[] | null | undefined>(null)
  const [state, setState] = useState<{
    tone: "info" | "error"
    text: string
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    if (!running) return
    const res = await api.files.get({ query: { dir: folder } })
    if (res.error) {
      setEntries(undefined)
      setState({
        tone: "error",
        text: messageOf(res.error, "Could not list files."),
      })
      return
    }
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- route schema is { dir, entries }
    setEntries((res.data as { entries: Entry[] }).entries)
    setState((prev) => (prev?.tone === "error" ? null : prev))
  }, [folder, running])

  useEffect(() => {
    setEntries(null)
    void load()
  }, [load])

  async function upload(files: FileList | File[]) {
    const list = Array.from(files)
    if (list.length === 0) return
    const tooBig = list.find((f) => f.size > MAX_BYTES)
    if (tooBig) {
      setState({
        tone: "error",
        text: `${tooBig.name} is ${bytes(tooBig.size)}. Files up to 8 MB can be uploaded.`,
      })
      return
    }
    setBusy(true)
    setState(null)
    let done = 0
    for (const file of list) {
      const res = await api.files.upload.post({ file, overwrite: "true" })
      if (res.error) {
        setState({
          tone: "error",
          text: `${file.name}: ${messageOf(res.error, "upload failed")}`,
        })
        break
      }
      done += 1
    }
    setBusy(false)
    if (done > 0) {
      setState({
        tone: "info",
        text: `${done} file${done > 1 ? "s" : ""} in ~/Inbox. Tell your agent to look there.`,
      })
      setFolder("~/Inbox")
      void load()
    }
  }

  function onDrop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    if (running && !busy) void upload(event.dataTransfer.files)
  }

  const current = FOLDERS.find((f) => f.id === folder)

  return (
    <section
      className="mt-3 border-t border-[var(--border-subtle)] pt-3"
      aria-label="Files"
    >
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="pp-console-h">Files</h2>
        <div role="tablist" aria-label="Folder" className="flex gap-1">
          {FOLDERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={folder === f.id}
              onClick={() => setFolder(f.id)}
              className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${
                folder === f.id
                  ? "bg-[var(--bg-chrome)] text-[var(--fg-ink)]"
                  : "text-[var(--fg-muted)]"
              } ${focusRing}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {!running ? (
        <p className="text-pretty text-[13px] leading-relaxed text-[var(--fg-muted)]">
          Start the desktop to upload files for your agent or download what it
          saved.
        </p>
      ) : (
        <>
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={`mb-2 flex items-center justify-between gap-2 rounded-md border border-dashed px-2.5 py-2 text-[12px] transition-colors ${
              dragging
                ? "border-[var(--red)] bg-[var(--bg-chrome)]"
                : "border-[var(--border-subtle)]"
            }`}
          >
            <span className="text-[var(--fg-muted)]">
              Drop files here, up to 8 MB each
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => input.current?.click()}
              className={`btn-aqua inline-flex items-center gap-1 px-2.5 py-1 font-mono text-[11px] font-medium disabled:opacity-45 ${focusRing}`}
            >
              <Upload className="size-3" aria-hidden />
              {busy ? "uploading…" : "upload"}
            </button>
            <input
              ref={input}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files) void upload(e.target.files)
                e.target.value = ""
              }}
            />
          </div>
          {state ? (
            <p
              role="status"
              className={`mb-2 text-pretty font-mono text-[11px] ${
                state.tone === "error"
                  ? "text-[var(--danger)]"
                  : "text-[var(--fg-muted)]"
              }`}
            >
              {state.text}
            </p>
          ) : null}
          {entries === undefined ? null : entries === null ? (
            <p className="font-mono text-[11px] text-[var(--fg-muted)]">
              loading…
            </p>
          ) : entries.length === 0 ? (
            <p className="text-pretty text-[13px] leading-relaxed text-[var(--fg-muted)]">
              {folder} is empty. {current?.note}.
            </p>
          ) : (
            <ul>
              {entries.slice(0, 30).map((entry) => (
                <li
                  key={entry.name}
                  className="flex min-h-9 items-center gap-2 border-b border-[var(--border-subtle)] last:border-b-0"
                >
                  {entry.kind === "dir" ? (
                    <Folder
                      className="size-3.5 shrink-0 text-[var(--fg-muted)]"
                      aria-hidden
                    />
                  ) : (
                    <FileText
                      className="size-3.5 shrink-0 text-[var(--fg-muted)]"
                      aria-hidden
                    />
                  )}
                  <span
                    className="min-w-0 flex-1 truncate text-[12px]"
                    title={entry.name}
                  >
                    {entry.name}
                  </span>
                  {entry.kind === "file" ? (
                    <>
                      <span className="shrink-0 font-mono text-[11px] text-[var(--fg-muted)] tabular-nums">
                        {bytes(entry.size)}
                      </span>
                      {entry.size <= MAX_BYTES ? (
                        <a
                          href={`/api/files/download?path=${encodeURIComponent(`${folder}/${entry.name}`)}`}
                          download={entry.name}
                          aria-label={`Download ${entry.name}`}
                          className={`grid size-7 shrink-0 place-items-center rounded text-[var(--fg-muted)] hover:bg-[var(--bg-chrome)] hover:text-[var(--fg-ink)] ${focusRing}`}
                        >
                          <Download className="size-3.5" aria-hidden />
                        </a>
                      ) : (
                        <span className="shrink-0 font-mono text-[10px] text-[var(--fg-muted)]">
                          over 8 MB
                        </span>
                      )}
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
