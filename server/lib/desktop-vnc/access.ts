import { eq } from "drizzle-orm"

import { auth } from "@/server/auth"
import { db } from "@/server/db"
import { desktop } from "@/server/db/schema"
import { authorizeDesktopStream } from "@/server/routes/desktop/service"

import { env } from "@/server/env"
import { e2bVncUpstream } from "@/server/lib/desktop-runtime/e2b-client"

import { decideVncProxy, type VncProxyDecision } from "./gate"

export async function authorizeVncProxy(
  desktopId: string,
  headers: Headers
): Promise<VncProxyDecision> {
  const session = await auth.api.getSession({ headers })
  if (!session) {
    return decideVncProxy({
      sessionUserId: null,
      desktop: null,
      stream: null,
    })
  }

  const [row] = await db
    .select({
      userId: desktop.userId,
      sandboxId: desktop.sandboxId,
      status: desktop.status,
    })
    .from(desktop)
    .where(eq(desktop.id, desktopId))
    .limit(1)

  const stream = await authorizeDesktopStream(
    session.user.id,
    session.session.activeOrganizationId ?? null,
    desktopId
  )

  const decision = decideVncProxy({
    sessionUserId: session.user.id,
    desktop: row
      ? {
          userId: row.userId,
          sandboxId: row.sandboxId,
          status: row.status,
        }
      : null,
    stream: stream.ok
      ? { ok: true }
      : {
          ok: false,
          status: stream.status,
          code: stream.code,
          message: stream.message,
        },
  })
  if (!decision.ok || env.DESKTOP_RUNTIME !== "e2b") return decision
  try {
    return { ...decision, upstream: await e2bVncUpstream(decision.sandboxId) }
  } catch {
    return {
      ok: false,
      status: 409,
      code: "DESKTOP_NOT_REACHABLE",
      message: "The desktop display is not reachable right now.",
    }
  }
}
