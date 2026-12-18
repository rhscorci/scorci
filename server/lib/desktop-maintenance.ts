import "server-only"

import { env } from "@/server/env"
import { pruneReplays } from "@/server/lib/replay"
import { reapWorkers } from "@/server/lib/workers"
import {
  pauseIdleDesktops,
  reconcileDesktops,
} from "@/server/routes/desktop/service"

const globalMaintenance = globalThis as typeof globalThis & {
  __scorciDesktopMaintenance?: boolean
}

export function startDesktopMaintenance(): void {
  if (globalMaintenance.__scorciDesktopMaintenance) return
  globalMaintenance.__scorciDesktopMaintenance = true

  const tick = () => {
    void reconcileDesktops()
      .then(() => pauseIdleDesktops())
      .then(() => reapWorkers())
      .then(() => pruneReplays())
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "unknown"
        console.error(`[desktop] maintenance failed: ${message}`)
      })
  }

  tick()
  if (env.DESKTOP_RECONCILE_MS > 0) {
    setInterval(tick, env.DESKTOP_RECONCILE_MS)
  }
}
