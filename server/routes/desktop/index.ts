import { Elysia, t } from "elysia"

import { authorizeVncProxy } from "@/server/lib/desktop-vnc/access"
import { proxyVncAsset } from "@/server/lib/desktop-vnc/http"
import { parseVncHttpPath } from "@/server/lib/desktop-vnc/url"
import { subscribeDesktopEvents } from "@/server/lib/desktop-events"
import { requireAuth } from "@/server/lib/require-auth"

import { DesktopModels, DesktopResponseSchema, SettleHelpBody } from "./model"
import {
  authorizeDesktopStream,
  createDesktopSnapshot,
  deleteDesktopSnapshot,
  getDesktopForUser,
  getStreamSyncPayload,
  getTeamMemberDesktop,
  listRecentAuditLogs,
  listSnapshotsForDesktop,
  listTeamDesktops,
  pauseDesktop,
  restoreDesktopSnapshot,
  setDesktopSharing,
  setTakeoverState,
  setTeamMemberTakeover,
  settleDesktopHelp,
  startOrResumeDesktop,
  terminateDesktop,
} from "./service"

function formatSseEvent(event: string, data: unknown): Uint8Array {
  return new TextEncoder().encode(
    `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  )
}

export const desktopRoutes = new Elysia({ prefix: "/desktop" })
  .use(requireAuth)
  .get(
    "/",
    {
      auth: true,
      response: {
        200: DesktopResponseSchema,
        401: DesktopModels.ErrorResponse,
      },
    },
    ({ user, session }) =>
      getDesktopForUser(user.id, session.activeOrganizationId)
  )
  .post(
    "/start",
    {
      auth: true,
      response: {
        200: DesktopResponseSchema,
        401: DesktopModels.ErrorResponse,
        502: DesktopModels.ErrorResponse,
        503: DesktopModels.ErrorResponse,
      },
    },
    async ({ user, session, status }) => {
      const result = await startOrResumeDesktop(
        user.id,
        session.activeOrganizationId
      )
      if (!result.ok) {
        return status(result.status, {
          code: result.code,
          message: result.message,
        })
      }
      return result.data
    }
  )
  .post(
    "/pause",
    {
      auth: true,
      response: {
        200: DesktopResponseSchema,
        401: DesktopModels.ErrorResponse,
        404: DesktopModels.ErrorResponse,
        502: DesktopModels.ErrorResponse,
        503: DesktopModels.ErrorResponse,
      },
    },
    async ({ user, session, status }) => {
      const result = await pauseDesktop(user.id, session.activeOrganizationId)
      if (!result.ok) {
        return status(result.status, {
          code: result.code,
          message: result.message,
        })
      }
      return result.data
    }
  )
  .post(
    "/terminate",
    {
      auth: true,
      response: {
        200: DesktopResponseSchema,
        401: DesktopModels.ErrorResponse,
        404: DesktopModels.ErrorResponse,
        502: DesktopModels.ErrorResponse,
        503: DesktopModels.ErrorResponse,
      },
    },
    async ({ user, session, status }) => {
      const result = await terminateDesktop(
        user.id,
        session.activeOrganizationId
      )
      if (!result.ok) {
        return status(result.status, {
          code: result.code,
          message: result.message,
        })
      }
      return result.data
    }
  )
  .post(
    "/takeover",
    {
      auth: true,
      body: DesktopModels.TakeoverBody,
      response: {
        200: DesktopResponseSchema,
        401: DesktopModels.ErrorResponse,
      },
    },
    ({ user, session, body }) =>
      setTakeoverState(user.id, body.active, session.activeOrganizationId)
  )
  .post(
    "/help/resolve",
    {
      auth: true,
      body: SettleHelpBody,
      response: {
        200: DesktopResponseSchema,
        400: DesktopModels.ErrorResponse,
        401: DesktopModels.ErrorResponse,
        402: DesktopModels.ErrorResponse,
        403: DesktopModels.ErrorResponse,
        404: DesktopModels.ErrorResponse,
      },
    },
    async ({ user, session, body, status }) => {
      const result = await settleDesktopHelp({
        actorUserId: user.id,
        ownerUserId: user.id,
        organizationId: session.activeOrganizationId,
        requestId: body.requestId,
        outcome: body.outcome,
        note: body.note,
      })
      if (!result.ok) {
        return status(result.status, {
          code: result.code,
          message: result.message,
        })
      }
      return result.data
    }
  )
  .post(
    "/share",
    {
      auth: true,
      body: DesktopModels.ShareBody,
      response: {
        200: DesktopResponseSchema,
        401: DesktopModels.ErrorResponse,
      },
    },
    ({ user, session, body }) =>
      setDesktopSharing(
        user.id,
        body.sharedWithOrg,
        session.activeOrganizationId
      )
  )
  .get(
    "/snapshots",
    {
      auth: true,
      response: {
        200: t.Array(DesktopModels.Snapshot),
        401: DesktopModels.ErrorResponse,
      },
    },
    async ({ user, session }) => {
      const state = await getDesktopForUser(
        user.id,
        session.activeOrganizationId
      )
      return state.desktop ? listSnapshotsForDesktop(state.desktop.id) : []
    }
  )
  .post(
    "/snapshots",
    {
      auth: true,
      body: DesktopModels.CreateSnapshotBody,
      response: {
        200: DesktopResponseSchema,
        401: DesktopModels.ErrorResponse,
        402: DesktopModels.ErrorResponse,
        409: DesktopModels.ErrorResponse,
        502: DesktopModels.ErrorResponse,
        503: DesktopModels.ErrorResponse,
      },
    },
    async ({ user, session, body, status }) => {
      const result = await createDesktopSnapshot(
        user.id,
        body,
        "human",
        session.activeOrganizationId
      )
      if (!result.ok) {
        return status(result.status, {
          code: result.code,
          message: result.message,
        })
      }
      return result.data
    }
  )
  .post(
    "/snapshots/:snapshotId/restore",
    {
      auth: true,
      params: t.Object({ snapshotId: t.String() }),
      response: {
        200: DesktopResponseSchema,
        401: DesktopModels.ErrorResponse,
        404: DesktopModels.ErrorResponse,
        502: DesktopModels.ErrorResponse,
        503: DesktopModels.ErrorResponse,
      },
    },
    async ({ user, session, params, status }) => {
      const result = await restoreDesktopSnapshot(
        user.id,
        params.snapshotId,
        "human",
        session.activeOrganizationId
      )
      if (!result.ok) {
        return status(result.status, {
          code: result.code,
          message: result.message,
        })
      }
      return result.data
    }
  )
  .delete(
    "/snapshots/:snapshotId",
    {
      auth: true,
      params: t.Object({ snapshotId: t.String() }),
      response: {
        200: DesktopModels.DeleteSnapshotResponse,
        401: DesktopModels.ErrorResponse,
        404: DesktopModels.ErrorResponse,
      },
    },
    async ({ user, params, status }) => {
      const result = await deleteDesktopSnapshot(user.id, params.snapshotId)
      if (!result.ok) {
        return status(result.status, {
          code: result.code,
          message: result.message,
        })
      }
      return {
        deletedId: result.deletedId,
        snapshots: result.snapshots,
      }
    }
  )
  .get(
    "/team",
    {
      auth: true,
      query: t.Object({
        organizationId: t.Optional(t.String()),
      }),
      response: {
        200: DesktopModels.TeamDesktopsResponse,
        400: DesktopModels.ErrorResponse,
        401: DesktopModels.ErrorResponse,
        403: DesktopModels.ErrorResponse,
        404: DesktopModels.ErrorResponse,
      },
    },
    async ({ user, session, query, status }) => {
      const orgId = query.organizationId ?? session.activeOrganizationId
      if (!orgId) {
        return status(400, {
          code: "NO_ACTIVE_ORGANIZATION",
          message: "Select or create an organization first.",
        })
      }
      const result = await listTeamDesktops(user.id, orgId)
      if (!result.ok) {
        return status(result.status, {
          code: result.code,
          message: result.message,
        })
      }
      return result.data
    }
  )
  .get(
    "/team/:memberUserId",
    {
      auth: true,
      params: t.Object({ memberUserId: t.String() }),
      query: t.Object({
        organizationId: t.Optional(t.String()),
      }),
      response: {
        200: DesktopResponseSchema,
        400: DesktopModels.ErrorResponse,
        401: DesktopModels.ErrorResponse,
        403: DesktopModels.ErrorResponse,
        404: DesktopModels.ErrorResponse,
      },
    },
    async ({ user, session, params, query, status }) => {
      const orgId = query.organizationId ?? session.activeOrganizationId
      if (!orgId) {
        return status(400, {
          code: "NO_ACTIVE_ORGANIZATION",
          message: "Select or create an organization first.",
        })
      }
      const result = await getTeamMemberDesktop(
        user.id,
        orgId,
        params.memberUserId
      )
      if (!result.ok) {
        return status(result.status, {
          code: result.code,
          message: result.message,
        })
      }
      return result.data
    }
  )
  .post(
    "/team/:memberUserId/takeover",
    {
      auth: true,
      params: t.Object({ memberUserId: t.String() }),
      query: t.Object({
        organizationId: t.Optional(t.String()),
      }),
      body: DesktopModels.TakeoverBody,
      response: {
        200: DesktopResponseSchema,
        400: DesktopModels.ErrorResponse,
        401: DesktopModels.ErrorResponse,
        402: DesktopModels.ErrorResponse,
        403: DesktopModels.ErrorResponse,
        404: DesktopModels.ErrorResponse,
      },
    },
    async ({ user, session, params, query, body, status }) => {
      const orgId = query.organizationId ?? session.activeOrganizationId
      if (!orgId) {
        return status(400, {
          code: "NO_ACTIVE_ORGANIZATION",
          message: "Select or create an organization first.",
        })
      }
      const result = await setTeamMemberTakeover(
        user.id,
        orgId,
        params.memberUserId,
        body.active
      )
      if (!result.ok) {
        return status(result.status, {
          code: result.code,
          message: result.message,
        })
      }
      return result.data
    }
  )
  .post(
    "/team/:memberUserId/help/resolve",
    {
      auth: true,
      params: t.Object({ memberUserId: t.String() }),
      query: t.Object({
        organizationId: t.Optional(t.String()),
      }),
      body: SettleHelpBody,
      response: {
        200: DesktopResponseSchema,
        400: DesktopModels.ErrorResponse,
        401: DesktopModels.ErrorResponse,
        402: DesktopModels.ErrorResponse,
        403: DesktopModels.ErrorResponse,
        404: DesktopModels.ErrorResponse,
      },
    },
    async ({ user, session, params, query, body, status }) => {
      const orgId = query.organizationId ?? session.activeOrganizationId
      const result = await settleDesktopHelp({
        actorUserId: user.id,
        ownerUserId: params.memberUserId,
        organizationId: orgId,
        requestId: body.requestId,
        outcome: body.outcome,
        note: body.note,
      })
      if (!result.ok) {
        return status(result.status, {
          code: result.code,
          message: result.message,
        })
      }
      return result.data
    }
  )
  .get(
    "/events",
    {
      auth: true,
      query: t.Object({
        desktopId: t.Optional(t.String()),
        after: t.Optional(t.String()),
        organizationId: t.Optional(t.String()),
      }),
    },
    async ({ user, session, query, request }) => {
      const orgId = query.organizationId ?? session.activeOrganizationId ?? null
      const authz = await authorizeDesktopStream(
        user.id,
        orgId,
        query.desktopId
      )
      if (!authz.ok) {
        return Response.json(
          { code: authz.code, message: authz.message },
          { status: authz.status }
        )
      }

      const encoder = new TextEncoder()
      let cleanup = () => {}

      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          let closed = false
          let unsubscribe = () => {}
          let pollTimer: ReturnType<typeof setInterval> | null = null
          let heartbeatTimer: ReturnType<typeof setInterval> | null = null

          cleanup = () => {
            if (closed) return
            closed = true
            unsubscribe()
            if (pollTimer) clearInterval(pollTimer)
            if (heartbeatTimer) clearInterval(heartbeatTimer)
            request.signal.removeEventListener("abort", cleanup)
            try {
              controller.close()
            } catch {
              // Ignore already closed stream
            }
          }

          const sendRaw = (chunk: Uint8Array) => {
            if (closed) return
            try {
              controller.enqueue(chunk)
            } catch {
              cleanup()
            }
          }

          request.signal.addEventListener("abort", cleanup)
          sendRaw(encoder.encode("retry: 3000\n\n"))

          if (!authz.desktopId) {
            sendRaw(
              formatSseEvent("sync", {
                desktop: null,
                auditLogs: [],
                snapshots: [],
              })
            )
            heartbeatTimer = setInterval(() => {
              sendRaw(encoder.encode(": heartbeat\n\n"))
            }, 15_000)
            return
          }

          const desktopId = authz.desktopId
          const seenAuditIds = new Set<string>()
          let lastSeenDate = query.after ? new Date(query.after) : null
          if (lastSeenDate && Number.isNaN(lastSeenDate.getTime())) {
            lastSeenDate = null
          }

          const syncPayload = await getStreamSyncPayload(
            desktopId,
            authz.ownerUserId,
            orgId,
            authz.readOnly
          )

          for (const entry of syncPayload.auditLogs) {
            seenAuditIds.add(entry.id)
            const entryTime = new Date(entry.createdAt)
            if (!lastSeenDate || entryTime > lastSeenDate) {
              lastSeenDate = entryTime
            }
          }

          sendRaw(formatSseEvent("sync", syncPayload))

          unsubscribe = subscribeDesktopEvents(desktopId, (event) => {
            if (event.type === "audit") {
              if (seenAuditIds.has(event.entry.id)) return
              seenAuditIds.add(event.entry.id)
              const entryTime = new Date(event.entry.createdAt)
              if (!lastSeenDate || entryTime > lastSeenDate) {
                lastSeenDate = entryTime
              }
              sendRaw(formatSseEvent("audit", event.entry))
              return
            }

            if (event.type === "desktop") {
              const viewerHolding = Boolean(
                event.desktop.takeoverActive &&
                event.desktop.takeoverByUserId === user.id
              )
              const viewerReadOnly = !viewerHolding
              let nextVncUrl = event.desktop.vncUrl
              if (nextVncUrl) {
                try {
                  const parsed = new URL(nextVncUrl)
                  if (viewerReadOnly) {
                    parsed.searchParams.set("view_only", "true")
                  } else {
                    parsed.searchParams.delete("view_only")
                  }
                  nextVncUrl = parsed.toString()
                } catch {
                  // keep URL as-is
                }
              }
              sendRaw(
                formatSseEvent("desktop", {
                  ...event.desktop,
                  vncUrl: nextVncUrl,
                })
              )
              return
            }

            if (event.type === "snapshots") {
              sendRaw(formatSseEvent("snapshots", event.snapshots))
              return
            }

            if (event.type === "help") {
              sendRaw(formatSseEvent("help", event.pending))
              return
            }

            if (event.type === "steer") {
              sendRaw(formatSseEvent("steer", event.messages))
              return
            }

            if (event.type === "workers") {
              sendRaw(formatSseEvent("workers", event.workers))
              return
            }

            if (event.type === "frame") {
              sendRaw(formatSseEvent("frame", event.frame))
            }
          })

          pollTimer = setInterval(async () => {
            if (closed) return
            try {
              const missed = await listRecentAuditLogs(desktopId, 90, {
                after: lastSeenDate ?? new Date(Date.now() - 10_000),
                limit: 50,
              })
              for (const entry of missed) {
                if (seenAuditIds.has(entry.id)) continue
                seenAuditIds.add(entry.id)
                const entryTime = new Date(entry.createdAt)
                if (!lastSeenDate || entryTime > lastSeenDate) {
                  lastSeenDate = entryTime
                }
                sendRaw(formatSseEvent("audit", entry))
              }
            } catch {
              // Ignore transient DB poll errors
            }
          }, 2500)

          heartbeatTimer = setInterval(() => {
            sendRaw(encoder.encode(": heartbeat\n\n"))
          }, 15_000)
        },
        cancel() {
          cleanup()
        },
      })

      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        },
      })
    }
  )
  .get("/vnc/*", { auth: true }, async ({ request, status }) => {
    const parsed = parseVncHttpPath(new URL(request.url).pathname)
    if (!parsed) {
      return status(404, {
        code: "VNC_ASSET_NOT_FOUND",
        message: "Not found.",
      })
    }
    const decision = await authorizeVncProxy(parsed.desktopId, request.headers)
    if (!decision.ok) {
      return status(decision.status, {
        code: decision.code,
        message: decision.message,
      })
    }
    return proxyVncAsset(
      request,
      decision.upstream ?? decision.upstreamPort,
      parsed.asset
    )
  })
