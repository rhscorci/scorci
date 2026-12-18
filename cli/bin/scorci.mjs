#!/usr/bin/env node
// scorci: connect an MCP client to a Scorci cloud desktop. No dependencies.
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import readline from "node:readline"

const VERSION = "0.1.0"
const ORIGIN = (process.env.SCORCI_URL || "https://scorci.cloud").replace(
  /\/+$/,
  ""
)
const ENDPOINT = `${ORIGIN}/mcp`
const DESKTOP = `${ORIGIN}/desktop`
const WIN = process.platform === "win32"
const home = (...p) => path.join(os.homedir(), ...p)

/* ------------------------------------------------------------------ style */

const TTY =
  process.stdout.isTTY && !process.env.NO_COLOR && process.env.TERM !== "dumb"
const paint = (open, close) => (s) =>
  TTY ? `\x1b[${open}m${s}\x1b[${close}m` : String(s)
const bold = paint("1", "22")
const dim = paint("2", "22")
const gold = paint("38;5;179", "39")
const sky = paint("38;5;117", "39")
const red = paint("38;5;203", "39")
const green = paint("38;5;150", "39")
const out = (s = "") => process.stdout.write(s + "\n")
const OK = green("✓")
const NO = dim("·")
const BAD = red("✕")

function banner() {
  out()
  out(`  ${gold("◯")}  ${bold("Scorci")}  ${dim(VERSION)}`)
  out(`     ${gold("Let agents work. Keep control.")}`)
  out()
}

class Fail extends Error {}
const fail = (msg) => {
  throw new Fail(msg)
}

function spinner(label) {
  if (!TTY) {
    out(`  ${label}`)
    return { stop: (line) => line && out(`  ${line}`) }
  }
  const frames = ["◜", "◠", "◝", "◞", "◡", "◟"]
  let i = 0
  const tick = () =>
    process.stdout.write(
      `\r\x1b[2K  ${gold(frames[i++ % frames.length])} ${label}`
    )
  tick()
  const t = setInterval(tick, 90)
  return {
    stop(line) {
      clearInterval(t)
      process.stdout.write("\r\x1b[2K")
      if (line) out(`  ${line}`)
    },
  }
}

/* ---------------------------------------------------------------- clients */

const which = (bin) => {
  const r = spawnSync(WIN ? "where" : "which", [bin], { stdio: "ignore" })
  return r.status === 0
}
const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"))
  } catch {
    return null
  }
}
const readText = (file) => {
  try {
    return fs.readFileSync(file, "utf8")
  } catch {
    return ""
  }
}
const jsonHas = (file) => Boolean(readJson(file)?.mcpServers?.scorci)
const tomlHas = (file) => /^\s*\[mcp_servers\.scorci\]/m.test(readText(file))
const copilotFile = () =>
  path.join(process.env.COPILOT_HOME || home(".copilot"), "mcp-config.json")

// kind: "cli" runs the client's own command, "json" merges its config file, "manual" prints what to paste.
const CLIENTS = [
  {
    id: "claude-code",
    name: "Claude Code",
    kind: "cli",
    bin: "claude",
    add: [["claude", "mcp", "add", "--transport", "http", "scorci", ENDPOINT]],
    remove: [["claude", "mcp", "remove", "scorci"]],
    connected: () =>
      spawnSync("claude", ["mcp", "get", "scorci"], {
        stdio: "ignore",
        shell: WIN,
      }).status === 0,
    after: "Open Claude Code, run /mcp and sign in to Scorci.",
  },
  {
    id: "codex",
    name: "Codex",
    kind: "cli",
    bin: "codex",
    add: [
      ["codex", "mcp", "add", "scorci", "--url", ENDPOINT],
      ["codex", "mcp", "login", "scorci"],
    ],
    remove: [["codex", "mcp", "remove", "scorci"]],
    connected: () => tomlHas(home(".codex", "config.toml")),
    after: "Codex is signed in. Ask it to use the scorci desktop.",
  },
  {
    id: "gemini",
    name: "Gemini CLI",
    kind: "cli",
    bin: "gemini",
    add: [["gemini", "mcp", "add", "--transport", "http", "scorci", ENDPOINT]],
    remove: [["gemini", "mcp", "remove", "scorci"]],
    connected: () => jsonHas(home(".gemini", "settings.json")),
    after: "Start gemini and sign in when Scorci asks.",
  },
  {
    id: "grok",
    name: "Grok CLI",
    kind: "cli",
    bin: "grok",
    add: [["grok", "mcp", "add", "--transport", "http", "scorci", ENDPOINT]],
    connected: () => tomlHas(home(".grok", "config.toml")),
    after: "A browser opens for sign-in the first time Grok uses Scorci.",
  },
  {
    id: "cursor",
    name: "Cursor",
    kind: "json",
    file: () => home(".cursor", "mcp.json"),
    entry: { url: ENDPOINT },
    installed: () => fs.existsSync(home(".cursor")) || which("cursor"),
    after: "Restart Cursor, or run: agent mcp login scorci",
  },
  {
    id: "copilot",
    name: "VS Code Copilot",
    kind: "json",
    file: copilotFile,
    entry: { type: "http", url: ENDPOINT },
    installed: () =>
      fs.existsSync(path.dirname(copilotFile())) || which("code"),
    after: "Start a Copilot session and choose Authenticate when asked.",
  },
  {
    id: "windsurf",
    name: "Windsurf",
    kind: "manual",
    installed: () =>
      fs.existsSync(home(".codeium", "windsurf")) || which("windsurf"),
    connected: () => jsonHas(home(".codeium", "windsurf", "mcp_config.json")),
    paste: () =>
      JSON.stringify(
        { mcpServers: { scorci: { serverUrl: ENDPOINT } } },
        null,
        2
      ),
    after:
      "In Cascade open MCP → Open MCP config file, paste this in, then refresh.",
  },
  {
    id: "claude-desktop",
    name: "Claude Desktop",
    kind: "manual",
    paste: () => ENDPOINT,
    after:
      "Settings → Connectors → Add custom connector. Paste the address and sign in.",
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    kind: "manual",
    paste: () => ENDPOINT,
    after:
      "Settings → Connectors (developer mode) → add a custom connector with this address.",
  },
]
const ALIASES = {
  claude: "claude-code",
  vscode: "copilot",
  "gemini-cli": "gemini",
  "grok-cli": "grok",
  "claude-ai": "claude-desktop",
}

function isInstalled(c) {
  if (c.installed) return c.installed()
  if (c.bin) return which(c.bin)
  return null // web or desktop apps we cannot see from here
}
function isConnected(c) {
  try {
    if (c.kind === "json") return jsonHas(c.file())
    if (c.connected && isInstalled(c) !== false) return c.connected()
  } catch {}
  return false
}
function find(id) {
  const key = ALIASES[id] || id
  const c = CLIENTS.find((x) => x.id === key)
  if (!c)
    fail(
      `Unknown client "${id}". Run ${bold("npx scorci-cli clients")} to see the list.`
    )
  return c
}

/* ------------------------------------------------------------- operations */

function run(argv) {
  out(dim(`  $ ${argv.join(" ")}`))
  const r = spawnSync(argv[0], argv.slice(1), { stdio: "inherit", shell: WIN })
  if (r.error?.code === "ENOENT")
    fail(
      `${argv[0]} is not on your PATH. Install it first, or run ${bold(`npx scorci-cli config`)} to see the manual setup.`
    )
  if (r.status !== 0) fail(`${argv[0]} stopped with exit code ${r.status}.`)
}

function writeJson(file, mutate) {
  let doc = {}
  if (fs.existsSync(file)) {
    const raw = fs.readFileSync(file, "utf8")
    try {
      doc = raw.trim() ? JSON.parse(raw) : {}
    } catch {
      fail(
        `${file} is not valid JSON, so it was left alone. Fix it, or run ${bold("npx scorci-cli config")} and add the entry by hand.`
      )
    }
    fs.copyFileSync(file, `${file}.bak`)
  }
  mutate(doc)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(doc, null, 2) + "\n")
}

function connect(c, { dry } = {}) {
  out(`  ${bold(c.name)} ${dim("→")} ${sky(ENDPOINT)}`)
  out()
  if (dry) {
    out(configText(c))
    return
  }
  if (c.kind === "cli") {
    c.add.forEach(run)
  } else if (c.kind === "json") {
    const file = c.file()
    const had = fs.existsSync(file)
    writeJson(file, (doc) => {
      doc.mcpServers = { ...doc.mcpServers, scorci: c.entry }
    })
    out(
      `  ${OK} Added scorci to ${file}${had ? dim("  (old file kept as .bak)") : ""}`
    )
  } else {
    out(indent(c.paste()))
  }
  out()
  out(`  ${gold("Next")}  ${c.after}`)
  out(`  ${dim("Watch or take over any time at")} ${sky(DESKTOP)}`)
  out()
}

function disconnect(c) {
  if (c.kind === "cli") {
    if (!c.remove)
      fail(
        `${c.name} has no remove command Scorci knows. Remove the "scorci" server in its MCP settings.`
      )
    c.remove.forEach(run)
  } else if (c.kind === "json") {
    const file = c.file()
    if (!jsonHas(file)) {
      out(`  ${NO} ${c.name} was not connected.`)
      return
    }
    writeJson(file, (doc) => {
      delete doc.mcpServers.scorci
    })
    out(
      `  ${OK} Removed scorci from ${file}  ${dim("(old file kept as .bak)")}`
    )
  } else {
    out(`  Remove the "scorci" entry in ${c.name}'s MCP or connector settings.`)
  }
}

const indent = (s) =>
  s
    .split("\n")
    .map((l) => `    ${l}`)
    .join("\n")

function configText(c) {
  if (c.kind === "cli") return indent(c.add.map((a) => a.join(" ")).join("\n"))
  if (c.kind === "json")
    return `    ${dim(c.file())}\n${indent(JSON.stringify({ mcpServers: { scorci: c.entry } }, null, 2))}`
  return indent(c.paste())
}

async function ping() {
  const t = Date.now()
  const r = await fetch(ENDPOINT, { signal: AbortSignal.timeout(15000) })
  return { status: r.status, ms: Date.now() - t, up: r.status === 401 || r.ok }
}

/* ---------------------------------------------------------------- picker */

function pick(items, title) {
  return new Promise((resolve) => {
    let i = Math.max(
      0,
      items.findIndex((x) => x.hint === "installed")
    )
    const draw = (first) => {
      if (!first) process.stdout.write(`\x1b[${items.length + 2}A`)
      process.stdout.write(
        `\x1b[2K  ${bold(title)}  ${dim("↑↓ to move, enter to connect, esc to quit")}\n\x1b[2K\n`
      )
      items.forEach((it, n) => {
        const on = n === i
        const mark =
          it.state === "connected"
            ? OK
            : it.state === "installed"
              ? gold("●")
              : NO
        const name = on ? bold(it.label.padEnd(18)) : it.label.padEnd(18)
        const pointer = on ? gold("›") : " "
        const note =
          it.state === "connected"
            ? green("connected")
            : it.state === "installed"
              ? dim("installed")
              : dim("")
        process.stdout.write(`\x1b[2K  ${pointer} ${mark} ${name} ${note}\n`)
      })
    }
    readline.emitKeypressEvents(process.stdin)
    process.stdin.setRawMode(true)
    process.stdout.write("\x1b[?25l")
    draw(true)
    const done = (v) => {
      process.stdin.setRawMode(false)
      process.stdin.removeListener("keypress", onKey)
      process.stdin.pause()
      process.stdout.write("\x1b[?25h\n")
      resolve(v)
    }
    const onKey = (_, k = {}) => {
      if (k.name === "up" || k.name === "k")
        i = (i - 1 + items.length) % items.length
      else if (k.name === "down" || k.name === "j") i = (i + 1) % items.length
      else if (k.name === "return") return done(items[i])
      else if (
        k.name === "escape" ||
        k.name === "q" ||
        (k.ctrl && k.name === "c")
      )
        return done(null)
      draw(false)
    }
    process.stdin.on("keypress", onKey)
  })
}

function survey() {
  return CLIENTS.map((c) => {
    const inst = isInstalled(c)
    const conn = isConnected(c)
    return {
      c,
      label: c.name,
      state: conn ? "connected" : inst ? "installed" : "other",
      hint: inst && !conn ? "installed" : "",
    }
  })
}

async function interactive() {
  banner()
  out(`  ${dim("A persistent cloud desktop for your AI agents.")}`)
  out(`  ${dim("One MCP address, a live view, and you can take over.")}`)
  out()
  const s = spinner("Looking for MCP clients on this machine")
  const items = survey()
  s.stop()
  const choice = await pick(items, "Connect Scorci to")
  if (!choice) {
    out(`  ${dim("Nothing changed.")}`)
    return
  }
  connect(choice.c)
}

/* --------------------------------------------------------------- commands */

async function doctor() {
  banner()
  out(`  ${bold("Service")}`)
  const s = spinner(`Reaching ${ENDPOINT}`)
  try {
    const p = await ping()
    s.stop(
      p.up
        ? `${OK} ${ENDPOINT}  ${dim(`${p.ms} ms`)}`
        : `${BAD} ${ENDPOINT} answered ${p.status}`
    )
  } catch (e) {
    s.stop(
      `${BAD} ${ENDPOINT} did not answer  ${dim(e.cause?.code || e.message)}`
    )
  }
  const major = Number(process.versions.node.split(".")[0])
  out(
    `  ${major >= 18 ? OK : BAD} Node ${process.versions.node}${major >= 18 ? "" : red("  (needs 18 or newer)")}`
  )
  out()
  out(`  ${bold("Clients")}`)
  for (const it of survey()) {
    const mark =
      it.state === "connected" ? OK : it.state === "installed" ? gold("●") : NO
    const note =
      it.state === "connected"
        ? green("connected")
        : it.state === "installed"
          ? `${dim("installed, not connected")}  ${dim("→")} scorci connect ${it.c.id}`
          : dim(
              isInstalled(it.c) === null ? "app, set up by hand" : "not found"
            )
    out(`  ${mark} ${it.label.padEnd(18)} ${note}`)
  }
  out()
}

async function status() {
  const s = spinner(`Reaching ${ENDPOINT}`)
  try {
    const p = await ping()
    if (!p.up) {
      s.stop(`${BAD} ${ENDPOINT} answered ${p.status}`)
      process.exitCode = 1
      return
    }
    s.stop(`${OK} ${bold("Scorci is up")}  ${dim(`${p.ms} ms`)}`)
    out(`    ${dim("MCP")}      ${sky(ENDPOINT)}`)
    out(`    ${dim("Desktop")}  ${sky(DESKTOP)}`)
    out(`    ${dim("Sign-in happens in your client, over OAuth.")}`)
  } catch (e) {
    s.stop(
      `${BAD} Could not reach ${ENDPOINT}  ${dim(e.cause?.code || e.message)}`
    )
    process.exitCode = 1
  }
}

function openDesktop() {
  const cmd =
    process.platform === "darwin" ? "open" : WIN ? "start" : "xdg-open"
  const r = spawnSync(cmd, WIN ? ['""', DESKTOP] : [DESKTOP], {
    stdio: "ignore",
    shell: WIN,
  })
  out(r.status === 0 ? `  ${OK} Opened ${sky(DESKTOP)}` : `  ${DESKTOP}`)
}

function clients() {
  out()
  for (const c of CLIENTS) {
    const how =
      c.kind === "cli"
        ? `runs ${c.bin} mcp add`
        : c.kind === "json"
          ? "writes its config file"
          : "shows what to paste"
    out(`  ${c.id.padEnd(16)} ${c.name.padEnd(18)} ${dim(how)}`)
  }
  out()
}

function help() {
  banner()
  out(`  A persistent cloud desktop for your AI agents. One MCP address,`)
  out(`  a live view, and you can take over when a step needs a person.`)
  out()
  out(`  ${bold("Usage")}`)
  const rows = [
    ["npx scorci-cli", "pick a client and connect it"],
    ["npx scorci-cli connect <client>", "add Scorci to that client"],
    ["npx scorci-cli disconnect <client>", "remove it again"],
    ["npx scorci-cli config <client>", "show the setup, change nothing"],
    ["npx scorci-cli doctor", "check the service and every client"],
    ["npx scorci-cli status", "is the service up"],
    ["npx scorci-cli open", "open your desktop in the browser"],
    ["npx scorci-cli clients", "list supported clients"],
    ["npx scorci-cli url", "print the MCP address"],
  ]
  for (const [a, b] of rows) out(`    ${a.padEnd(38)} ${dim(b)}`)
  out()
  out(`  ${bold("Examples")}`)
  out(`    ${dim("$")} npx scorci-cli connect claude-code`)
  out(`    ${dim("$")} npx scorci-cli connect cursor --dry-run`)
  out()
  out(
    `  ${dim(`MCP address ${ENDPOINT}  ·  set SCORCI_URL for another deployment`)}`
  )
  out()
}

/* ------------------------------------------------------------------- main */

async function main() {
  const args = process.argv.slice(2)
  const dry = args.includes("--dry-run")
  const [cmd, arg] = args.filter(
    (a) => !a.startsWith("--") || a === "--help" || a === "--version"
  )
  switch (cmd) {
    case undefined:
      if (process.stdin.isTTY && process.stdout.isTTY) return interactive()
      return help()
    case "connect":
    case "add":
      if (!arg) {
        if (process.stdin.isTTY && process.stdout.isTTY) return interactive()
        fail(
          `Name a client, for example ${bold("npx scorci-cli connect claude-code")}.`
        )
      }
      out()
      return connect(find(arg), { dry })
    case "disconnect":
    case "remove":
      if (!arg)
        fail(
          `Name a client, for example ${bold("npx scorci-cli disconnect cursor")}.`
        )
      out()
      disconnect(find(arg))
      return out()
    case "config":
      if (!arg)
        fail(
          `Name a client, for example ${bold("npx scorci-cli config cursor")}.`
        )
      {
        const c = find(arg)
        out()
        out(configText(c))
        out()
        out(`  ${dim(c.after)}`)
        out()
      }
      return
    case "doctor":
      return doctor()
    case "status":
      return status()
    case "open":
      return openDesktop()
    case "clients":
    case "list":
      return clients()
    case "url":
      return out(ENDPOINT)
    case "version":
    case "--version":
    case "-v":
      return out(VERSION)
    case "help":
    case "--help":
    case "-h":
      return help()
    default:
      fail(`Unknown command "${cmd}". Run ${bold("npx scorci-cli help")}.`)
  }
}

main().catch((e) => {
  if (TTY) process.stdout.write("\x1b[?25h")
  if (e instanceof Fail) {
    console.error(`\n  ${BAD} ${e.message}\n`)
  } else {
    console.error(`\n  ${BAD} ${e?.message || e}\n`)
  }
  process.exit(1)
})
