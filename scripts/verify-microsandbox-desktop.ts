import { writeFileSync } from "node:fs"

import type * as RuntimeModule from "../server/lib/desktop-runtime/microsandbox"
import type * as TypeModule from "../server/lib/type-help-code"

const { createMicrosandboxRuntime } = (await import(
  new URL("../server/lib/desktop-runtime/microsandbox.ts", import.meta.url).href
)) as typeof RuntimeModule

const { buildTypeCodeCommand, interpretTypeResult } = (await import(
  new URL("../server/lib/type-help-code.ts", import.meta.url).href
)) as typeof TypeModule

const PAGE_URL = "http://127.0.0.1:8765/otp.html"
const CODE = "482913"
const USER_ID = "verify-otp"

const runtime = createMicrosandboxRuntime({
  image: process.env.MICROSANDBOX_DESKTOP_IMAGE ?? "scorci-desktop:local",
  memoryMib: Number(process.env.MICROSANDBOX_DESKTOP_MEMORY_MIB ?? 1536),
  cpus: Number(process.env.MICROSANDBOX_DESKTOP_CPUS ?? 2),
  vncHost: process.env.MICROSANDBOX_VNC_HOST ?? "127.0.0.1",
  vncBind: process.env.MICROSANDBOX_VNC_BIND ?? "127.0.0.1",
})

const otpHtml = `<!doctype html>
<meta charset="utf-8">
<title>OTP</title>
<body style="margin:40px;background:#ffffff;color:#111111;font:24px sans-serif">
<label for="otp">Verification code</label>
<input id="otp" name="otp" autocomplete="one-time-code" style="font-size:32px;padding:8px">
</body>`

const navigateScript = `
const target = ${JSON.stringify(PAGE_URL)}
const list = await fetch("http://127.0.0.1:9222/json/list").then((res) => res.json())
const page = (Array.isArray(list) ? list : []).find((item) => item && item.type === "page" && item.webSocketDebuggerUrl)
if (!page) {
  console.error("no-page")
  process.exit(1)
}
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
    if (data.error) reject(new Error(JSON.stringify(data.error)))
    else resolve("navigated")
  })
  ws.send(JSON.stringify({ id: 1, method: "Page.navigate", params: { url: target } }))
})
ws.close()
console.log(value)
`.trim()

const readScript = `
const list = await fetch("http://127.0.0.1:9222/json/list").then((res) => res.json())
const page = (Array.isArray(list) ? list : []).find((item) => item && item.type === "page" && typeof item.url === "string" && item.url.startsWith("http://127.0.0.1:8765/") && item.webSocketDebuggerUrl)
if (!page) {
  console.error("no-page")
  process.exit(1)
}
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
  ws.send(JSON.stringify({
    id: 1,
    method: "Runtime.evaluate",
    params: { expression: 'document.querySelector(\\'input[autocomplete="one-time-code"]\\')?.value || ""', returnByValue: true },
  }))
})
ws.close()
process.stdout.write(String(value ?? ""))
`.trim()

function assertOk(
  label: string,
  result: { exitCode: number; stdout: string; stderr: string }
) {
  if (result.exitCode !== 0) {
    throw new Error(
      `${label} failed (${result.exitCode})\n${result.stdout}\n${result.stderr}`
    )
  }
}

const created = await runtime.create({
  templateId: "scorci-desktop:local",
  userId: USER_ID,
})
console.log(`sandbox ${created.sandboxId}`)
const vncUrl = runtime.vncUrl(created.sandboxId)
console.log(`vnc ${vncUrl}`)

const version = await runtime.run(
  created.sandboxId,
  "/usr/local/bin/scorci-ensure-browser && curl -fsS http://127.0.0.1:9222/json/version"
)
assertOk("cdp", version)
console.log(version.stdout.trim())

await runtime.writeFile(created.sandboxId, "/tmp/otp.html", otpHtml)
await runtime.writeFile(created.sandboxId, "/tmp/navigate.mjs", navigateScript)
await runtime.writeFile(created.sandboxId, "/tmp/read-otp.mjs", readScript)

const server = await runtime.run(
  created.sandboxId,
  "mkdir -p /tmp/otp-www && cp /tmp/otp.html /tmp/otp-www/otp.html && setsid --fork python3 -m http.server 8765 --directory /tmp/otp-www >/tmp/http.log 2>&1 < /dev/null && echo served"
)
assertOk("http", server)

const navigated = await runtime.run(
  created.sandboxId,
  "node /tmp/navigate.mjs && for i in $(seq 1 50); do curl -fsS http://127.0.0.1:9222/json/list | grep -q '127.0.0.1:8765/otp.html' && exit 0; sleep 0.2; done; echo page-missing >&2; curl -fsS http://127.0.0.1:9222/json/list >&2 || true; exit 1"
)
assertOk("navigate", navigated)

const typed = await runtime.run(created.sandboxId, buildTypeCodeCommand(), {
  stdin: CODE,
  timeoutMs: 20_000,
  envs: { SCORCI_PAGE_URL: PAGE_URL },
})
const outcome = interpretTypeResult(typed.exitCode, typed.stderr)
console.log(`submit_code ${outcome}`)
if (outcome !== "typed") {
  throw new Error(
    `submit_code outcome ${outcome}\n${typed.stdout}\n${typed.stderr}`
  )
}

const read = await runtime.run(created.sandboxId, "node /tmp/read-otp.mjs")
assertOk("read", read)
console.log(`field ${read.stdout}`)
if (read.stdout !== CODE) {
  throw new Error(`field value ${read.stdout}`)
}

const png = Buffer.from(await runtime.screenshot(created.sandboxId), "base64")
writeFileSync("/tmp/scorci-msb-desktop.png", png)
writeFileSync("/opt/cursor/artifacts/microsandbox-desktop.png", png)
console.log(`screenshot bytes ${png.length}`)

if (vncUrl) {
  const response = await fetch(vncUrl)
  console.log(
    `novnc ${response.status} ${response.headers.get("content-type")}`
  )
  if (!response.ok) throw new Error(`noVNC HTTP ${response.status}`)
}
