import http from "node:http"
import type { IncomingMessage } from "node:http"
import type { Duplex } from "node:stream"
import { WebSocket } from "ws"

import { authorizeVncProxy } from "./access"
import {
  handleVncUpgrade,
  matchVncWebSocketPath,
  vncUpstreamWebSocketUrl,
} from "./upgrade-handler"

let installed = false

export function installVncUpgradeHook(): void {
  if (installed) return
  installed = true
  const original = http.Server.prototype.emit
  http.Server.prototype.emit = function (
    this: http.Server,
    event: string,
    ...args: unknown[]
  ) {
    if (event !== "upgrade") {
      return original.apply(this, [event, ...args] as Parameters<
        typeof original
      >)
    }
    const [req, socket, head] = args as [IncomingMessage, Duplex, Buffer]
    if (!matchVncWebSocketPath(req.url)) {
      return original.apply(this, [event, ...args] as Parameters<
        typeof original
      >)
    }
    // The /api catch-all ends matched upgrades, so this path is taken before Next's listener.
    void handleVncUpgrade(req, socket, head, {
      authorize: authorizeVncProxy,
      openUpstream: (port, decision) =>
        decision.upstream
          ? new WebSocket(decision.upstream.wsUrl, "binary", {
              headers: decision.upstream.headers,
            })
          : new WebSocket(vncUpstreamWebSocketUrl(port), "binary"),
    }).catch(() => {
      if (!socket.destroyed) socket.destroy()
    })
    return true
  }
}
