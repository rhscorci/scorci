const ENSURE_BROWSER_CMD = "/usr/local/bin/scorci-ensure-browser"

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

export const TYPE_OTP_SCRIPT = `
const chunks = []
for await (const chunk of process.stdin) chunks.push(chunk)
const code = Buffer.concat(chunks).toString("utf8")
const expected = process.env.SCORCI_PAGE_URL || ""

function finish(token) {
  process.stderr.write(token)
  process.exit(token === "typed" ? 0 : 1)
}

function canonical(raw) {
  try {
    const url = new URL(raw)
    if (url.protocol !== "http:" && url.protocol !== "https:") return ""
    url.hash = ""
    url.username = ""
    url.password = ""
    url.hostname = url.hostname.toLowerCase()
    if ((url.protocol === "http:" && url.port === "80") || (url.protocol === "https:" && url.port === "443")) {
      url.port = ""
    }
    return url.toString()
  } catch {
    return ""
  }
}

try {
  const list = await fetch("http://127.0.0.1:9222/json/list").then((res) => res.json())
  const page = (Array.isArray(list) ? list : []).find((item) => {
    return item && item.type === "page" && typeof item.url === "string" && canonical(item.url) === expected && typeof item.webSocketDebuggerUrl === "string"
  })
  if (!page) finish("page-mismatch")
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", () => resolve(), { once: true })
    ws.addEventListener("error", () => reject(new Error("cdp")), { once: true })
  })
  const value = await new Promise((resolve, reject) => {
    ws.addEventListener("message", (event) => {
      let data
      try { data = JSON.parse(String(event.data)) } catch { return }
      if (data.id !== 1) return
      if (data.error) reject(new Error("cdp"))
      else resolve(data.result && data.result.result && data.result.result.value)
    })
    const selectors = [
      'input[autocomplete="one-time-code"]',
      'input[name*="otp" i]',
      'input[name*="code" i]',
      'input[id*="otp" i]',
      'input[id*="code" i]',
      'input[inputmode="numeric"]',
    ]
    const expression =
      '(() => { const code = ' +
      JSON.stringify(code) +
      '; const field = ' +
      JSON.stringify(selectors) +
      '.map((sel) => document.querySelector(sel)).find(Boolean); if (!field) return "no-field"; field.focus(); field.value = code; field.dispatchEvent(new Event("input", { bubbles: true })); field.dispatchEvent(new Event("change", { bubbles: true })); return "typed"; })()'
    ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, returnByValue: true } }))
  })
  ws.close()
  finish(value === "typed" ? "typed" : "no-field")
} catch {
  finish("failed")
}
`.trim()

export function buildTypeCodeCommand(): string {
  return `${ENSURE_BROWSER_CMD} && node --input-type=module -e ${shellQuote(TYPE_OTP_SCRIPT)}`
}

export function interpretTypeResult(
  exitCode: number,
  stderr: string
): "typed" | "page-mismatch" | "no-field" | "failed" {
  const token = stderr.trim()
  if (exitCode === 0 && token === "typed") return "typed"
  if (token === "page-mismatch" || token === "no-field" || token === "failed") {
    return token
  }
  return "failed"
}
