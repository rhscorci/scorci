import assert from "node:assert/strict"
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http"
import { connect, type AddressInfo } from "node:net"
import test from "node:test"
import { WebSocket, WebSocketServer } from "ws"

import type * as UpgradeModule from "./upgrade-handler"
import type * as UrlModule from "./url"
import type { VncProxyDecision } from "./gate"

const { handleVncUpgrade } = (await import(
  new URL("./upgrade-handler.ts", import.meta.url).href
)) as typeof UpgradeModule
const { toBrowserVncUrl } = (await import(
  new URL("./url.ts", import.meta.url).href
)) as typeof UrlModule

const denied: VncProxyDecision = {
  ok: false,
  status: 403,
  code: "FORBIDDEN",
  message: "Access denied for this desktop stream.",
}

const unauthenticated: VncProxyDecision = {
  ok: false,
  status: 401,
  code: "UNAUTHORIZED",
  message: "Authentication required",
}

const allowed: VncProxyDecision = {
  ok: true,
  sandboxId: "desk-user-a",
  upstreamPort: 20021,
}

function listen(server: ReturnType<typeof createServer>): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address() as AddressInfo
      resolve(address.port)
    })
  })
}

function rawUpgrade(port: number, path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, "127.0.0.1", () => {
      socket.write(
        `GET ${path} HTTP/1.1\r\n` +
          "Host: 127.0.0.1\r\n" +
          "Upgrade: websocket\r\n" +
          "Connection: Upgrade\r\n" +
          "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n" +
          "Sec-WebSocket-Version: 13\r\n\r\n"
      )
    })
    let body = ""
    socket.on("data", (chunk) => {
      body += chunk.toString("utf8")
      if (body.includes("\r\n\r\n")) {
        socket.end()
        resolve(body)
      }
    })
    socket.on("error", reject)
  })
}

test("unauthenticated and other-user upgrades are rejected before dialing", async () => {
  const dialed: number[] = []
  const decisions = new Map<string, VncProxyDecision>([
    ["guest", unauthenticated],
    ["other", denied],
  ])
  const server = createServer()
  server.on("upgrade", (req, socket, head) => {
    void handleVncUpgrade(req, socket, head, {
      authorize: async (desktopId) =>
        decisions.get(desktopId) ?? unauthenticated,
      openUpstream: (port) => {
        dialed.push(port)
        return new WebSocket("ws://127.0.0.1:9")
      },
    })
  })
  const port = await listen(server)
  try {
    const anonymous = await rawUpgrade(
      port,
      "/api/desktop/vnc/guest/websockify"
    )
    const stranger = await rawUpgrade(port, "/api/desktop/vnc/other/websockify")
    assert.match(anonymous, /^HTTP\/1\.1 401 /)
    assert.match(anonymous, /UNAUTHORIZED/)
    assert.match(stranger, /^HTTP\/1\.1 403 /)
    assert.match(stranger, /FORBIDDEN/)
    assert.deepEqual(dialed, [])
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test("the owner upgrade pipes a binary frame to the local websockify port", async () => {
  const echo = new WebSocketServer({ host: "127.0.0.1", port: 0 })
  await new Promise<void>((resolve) => echo.on("listening", () => resolve()))
  const echoPort = (echo.address() as AddressInfo).port
  echo.on("connection", (socket) => {
    socket.on("message", (data, isBinary) => {
      socket.send(data, { binary: isBinary })
    })
  })

  const dialed: number[] = []
  const server = createServer((_req: IncomingMessage, res: ServerResponse) => {
    res.statusCode = 426
    res.end()
  })
  server.on("upgrade", (req, socket, head) => {
    void handleVncUpgrade(req, socket, head, {
      authorize: async () => allowed,
      openUpstream: (port) => {
        dialed.push(port)
        return new WebSocket(`ws://127.0.0.1:${echoPort}/websockify`, "binary")
      },
    })
  })
  const port = await listen(server)
  const client = new WebSocket(
    `ws://127.0.0.1:${port}/api/desktop/vnc/owner/websockify`,
    "binary"
  )
  try {
    await new Promise<void>((resolve, reject) => {
      client.once("open", () => resolve())
      client.once("error", reject)
    })
    const payload = Buffer.from([1, 2, 3, 4])
    const echoed = new Promise<Buffer>((resolve) => {
      client.once("message", (data) => {
        resolve(Buffer.from(data as Buffer))
      })
    })
    client.send(payload, { binary: true })
    assert.deepEqual(await echoed, payload)
    assert.deepEqual(dialed, [allowed.upstreamPort])
  } finally {
    client.close()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    await new Promise<void>((resolve) => echo.close(() => resolve()))
  }
})

function novnc16Path(pageHref: string): string {
  const page = new URL(pageHref)
  const path = page.searchParams.get("path") ?? "websockify"
  const ws = new URL(path, page.href)
  return `${ws.pathname}${ws.search}`
}

test("the websocket noVNC opens from the page reaches websockify when the session cookie is present", async () => {
  const page = toBrowserVncUrl({
    storedUrl: "http://127.0.0.1:20592/vnc.html?autoconnect=true&resize=scale",
    desktopId: "owner",
    origin: "https://nightly.scorci.cloud",
    viewOnly: true,
  })
  assert.ok(page)

  const echo = new WebSocketServer({ host: "127.0.0.1", port: 0 })
  await new Promise<void>((resolve) => echo.on("listening", () => resolve()))
  const echoPort = (echo.address() as AddressInfo).port
  echo.on("connection", (socket, request) => {
    assert.equal(request.url?.split("?")[0], "/websockify")
    socket.on("message", (data, isBinary) => {
      socket.send(data, { binary: isBinary })
    })
  })

  const dialed: number[] = []
  const server = createServer()
  server.on("upgrade", (req, socket, head) => {
    void handleVncUpgrade(req, socket, head, {
      authorize: async (_desktopId, headers) => {
        if (headers.get("cookie") !== "better-auth.session_token=live") {
          return unauthenticated
        }
        return allowed
      },
      openUpstream: (port) => {
        dialed.push(port)
        return new WebSocket(`ws://127.0.0.1:${echoPort}/websockify`, "binary")
      },
    }).then((handled) => {
      if (!handled) socket.end()
    })
  })
  const port = await listen(server)
  const client = new WebSocket(
    `ws://127.0.0.1:${port}${novnc16Path(page)}`,
    "binary",
    { headers: { cookie: "better-auth.session_token=live" } }
  )
  try {
    await new Promise<void>((resolve, reject) => {
      client.once("open", () => resolve())
      client.once("error", reject)
    })
    const payload = Buffer.from([9, 8, 7])
    const echoed = new Promise<Buffer>((resolve) => {
      client.once("message", (data) => resolve(Buffer.from(data as Buffer)))
    })
    client.send(payload, { binary: true })
    assert.deepEqual(await echoed, payload)
    assert.deepEqual(dialed, [allowed.upstreamPort])
  } finally {
    client.close()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    await new Promise<void>((resolve) => echo.close(() => resolve()))
  }
})

test("a non-VNC upgrade is left untouched", async () => {
  let consumed = true
  const server = createServer()
  server.on("upgrade", async (req, socket, head) => {
    consumed = await handleVncUpgrade(req, socket, head, {
      authorize: async () => allowed,
      openUpstream: () => new WebSocket("ws://127.0.0.1:9"),
    })
    if (!consumed) {
      socket.write(
        "HTTP/1.1 404 No\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
      )
      socket.end()
    }
  })
  const port = await listen(server)
  try {
    const body = await rawUpgrade(port, "/_next/webpack-hmr")
    assert.equal(consumed, false)
    assert.match(body, /^HTTP\/1\.1 404 /)
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})
