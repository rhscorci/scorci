import { createHmac, timingSafeEqual } from "node:crypto"
import { posix } from "node:path"

import { shellQuote } from "./agent-tools"

/*
 * Files in and out of the desktop. Everything is plain shell run inside the
 * VM (base64 in, base64 out) so it works the same on every runtime. The pure
 * parts live here and are unit tested; callers only run the commands.
 */

export const HOME = "/home/agent"
export const INBOX = `${HOME}/Inbox`
export const DOWNLOADS = `${HOME}/Downloads`

/** Largest file moved through the UI or a download link. */
export const MAX_TRANSFER_BYTES = 8 * 1024 * 1024
/** Largest file an agent gets back inline in a tool result. */
export const MAX_INLINE_BYTES = 256 * 1024
export const MAX_LIST_ENTRIES = 500

export const EXIT_OUTSIDE_HOME = 3
export const EXIT_TOO_LARGE = 4
export const EXIT_NOT_FOUND = 5

export type PathCheck =
  | { ok: true; path: string }
  | { ok: false; message: string }

/** Accepts "~/x", "x" (relative to home) or an absolute path inside home. */
export function resolveDesktopPath(input: string): PathCheck {
  const raw = input.trim()
  if (!raw) return { ok: false, message: "Path is empty." }
  if (/[\0\n\r]/.test(raw))
    return { ok: false, message: "Path has invalid characters." }
  if (raw.length > 1024) return { ok: false, message: "Path is too long." }
  const absolute =
    raw === "~"
      ? HOME
      : raw.startsWith("~/")
        ? `${HOME}/${raw.slice(2)}`
        : raw.startsWith("/")
          ? raw
          : `${HOME}/${raw}`
  const path = posix.normalize(absolute).replace(/\/+$/, "") || "/"
  if (path !== HOME && !path.startsWith(`${HOME}/`)) {
    return {
      ok: false,
      message: `Only files under ${HOME} (~) can be moved in or out.`,
    }
  }
  return { ok: true, path }
}

/** Display form: /home/agent/Downloads/a.pdf → ~/Downloads/a.pdf */
export function displayPath(path: string): string {
  return path === HOME
    ? "~"
    : path.startsWith(`${HOME}/`)
      ? `~/${path.slice(HOME.length + 1)}`
      : path
}

/**
 * Resolve symlinks inside the VM and stop unless the real path is still
 * under home. `mode` -e needs the file to exist, -m allows a new file.
 */
function guard(variable: string, path: string, mode: "-e" | "-m"): string {
  return [
    `${variable}=$(realpath ${mode} -- ${shellQuote(path)} 2>/dev/null) || exit ${EXIT_NOT_FOUND}`,
    `case "$${variable}" in ${HOME}|${HOME}/*) ;; *) exit ${EXIT_OUTSIDE_HOME} ;; esac`,
  ].join("\n")
}

export function listCommand(dir: string): string {
  return [
    "set -u",
    `mkdir -p ${shellQuote(INBOX)} ${shellQuote(DOWNLOADS)} 2>/dev/null || true`,
    guard("d", dir, "-e"),
    `[ -d "$d" ] || exit ${EXIT_NOT_FOUND}`,
    `find "$d" -mindepth 1 -maxdepth 1 -not -name '.*' -printf '%y\\t%s\\t%T@\\t%f\\n' 2>/dev/null | head -n ${MAX_LIST_ENTRIES}`,
  ].join("\n")
}

export type FileEntry = {
  name: string
  kind: "file" | "dir" | "link"
  size: number
  modifiedAt: string
}

export function parseList(stdout: string): FileEntry[] {
  const entries: FileEntry[] = []
  for (const line of stdout.split("\n")) {
    const [type, size, mtime, ...rest] = line.split("\t")
    const name = rest.join("\t")
    if (!type || !name) continue
    const kind =
      type === "d"
        ? "dir"
        : type === "l"
          ? "link"
          : type === "f"
            ? "file"
            : null
    if (!kind) continue
    const seconds = Number(mtime)
    entries.push({
      name,
      kind,
      size: Number(size) || 0,
      modifiedAt: new Date(
        Number.isFinite(seconds) ? seconds * 1000 : 0
      ).toISOString(),
    })
  }
  return entries.sort((a, b) =>
    a.kind === b.kind
      ? b.modifiedAt.localeCompare(a.modifiedAt)
      : a.kind === "dir"
        ? -1
        : 1
  )
}

/** Prints "<size>\n<base64>" or exits with one of the EXIT_ codes. */
export function readCommand(path: string, maxBytes: number): string {
  return [
    "set -u",
    guard("f", path, "-e"),
    `[ -f "$f" ] || exit ${EXIT_NOT_FOUND}`,
    `s=$(stat -c %s -- "$f")`,
    `[ "$s" -le ${maxBytes} ] || { echo "$s"; exit ${EXIT_TOO_LARGE}; }`,
    `echo "$s"`,
    `base64 -w0 -- "$f"`,
  ].join("\n")
}

export function parseRead(stdout: string): { size: number; bytes: Buffer } {
  const newline = stdout.indexOf("\n")
  const size = Number(stdout.slice(0, newline))
  const bytes = Buffer.from(stdout.slice(newline + 1).trim(), "base64")
  return { size: Number.isFinite(size) ? size : bytes.length, bytes }
}

/** Reads base64 from stdin and writes it atomically; never overwrites a directory. */
export function writeCommand(path: string, overwrite: boolean): string {
  return [
    "set -u",
    `mkdir -p -- ${shellQuote(posix.dirname(path))}`,
    guard("f", path, "-m"),
    `[ -d "$f" ] && exit ${EXIT_NOT_FOUND}`,
    overwrite ? "" : `[ -e "$f" ] && exit 6`,
    `t="$f.part.$$"`,
    `base64 -d > "$t" && mv -f -- "$t" "$f" || { rm -f -- "$t"; exit 1; }`,
    `chown agent:agent -- "$f" 2>/dev/null || true`,
    `stat -c %s -- "$f"`,
  ]
    .filter(Boolean)
    .join("\n")
}

export function exitMessage(code: number, path: string, size?: number): string {
  const shown = displayPath(path)
  switch (code) {
    case EXIT_OUTSIDE_HOME:
      return `${shown} points outside ${HOME}.`
    case EXIT_TOO_LARGE:
      return `${shown} is ${formatBytes(size ?? 0)}, over the limit.`
    case EXIT_NOT_FOUND:
      return `${shown} was not found.`
    case 6:
      return `${shown} already exists.`
    default:
      return `Could not access ${shown}.`
  }
}

/** Keep the base name, drop anything that could become a path or a shell trick. */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? ""
  const cleaned = base
    .normalize("NFC")
    // oxlint-disable-next-line eslint/no-control-regex -- stripping control characters is the point
    .replace(/[\0-\x1f\x7f]/g, "")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 180)
  return cleaned || "upload"
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

const MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  pdf: "application/pdf",
  csv: "text/csv",
  txt: "text/plain",
  md: "text/markdown",
  json: "application/json",
  html: "text/html",
  zip: "application/zip",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}

export function mimeFor(name: string): string {
  const ext = name.toLowerCase().split(".").pop() ?? ""
  return MIME[ext] ?? "application/octet-stream"
}

export function looksLikeText(bytes: Buffer): boolean {
  const sample = bytes.subarray(0, 4096)
  if (sample.includes(0)) return false
  return (
    Buffer.from(sample.toString("utf8"), "utf8").equals(sample) ||
    sample.length === 4096
  )
}

/* Short-lived signed links so an agent can hand a big file to its client. */

export const LINK_TTL_SECONDS = 15 * 60

function b64(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url")
}

export function signFileLink(
  secret: string,
  input: { userId: string; path: string; exp: number }
): string {
  const body = b64(JSON.stringify([input.userId, input.path, input.exp]))
  const mac = createHmac("sha256", secret)
    .update(`file-link.${body}`)
    .digest("base64url")
  return `${body}.${mac}`
}

export function verifyFileLink(
  secret: string,
  token: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): { userId: string; path: string } | null {
  const [body, mac] = token.split(".")
  if (!body || !mac) return null
  const expected = createHmac("sha256", secret)
    .update(`file-link.${body}`)
    .digest()
  const given = Buffer.from(mac, "base64url")
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return null
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8")
    )
    if (!Array.isArray(parsed) || parsed.length !== 3) return null
    const [userId, path, exp] = parsed
    if (
      typeof userId !== "string" ||
      typeof path !== "string" ||
      typeof exp !== "number"
    )
      return null
    if (exp < nowSeconds) return null
    const checked = resolveDesktopPath(path)
    return checked.ok ? { userId, path: checked.path } : null
  } catch {
    return null
  }
}
