import { Elysia, t } from "elysia"

import { NOTIFY_EVENTS } from "@/server/lib/notify-format"
import {
  createChannel,
  deleteChannel,
  listChannels,
  sendTestAlert,
  updateChannel,
} from "@/server/lib/notify"
import { requireAuth } from "@/server/lib/require-auth"

const Kind = t.Union([
  t.Literal("telegram"),
  t.Literal("slack"),
  t.Literal("discord"),
  t.Literal("webhook"),
])
const Event = t.Union([
  t.Literal("help_requested"),
  t.Literal("desktop_stopped"),
  t.Literal("quota_reached"),
])

const Channel = t.Object({
  id: t.String(),
  kind: Kind,
  label: t.String(),
  display: t.String(),
  events: t.Array(Event),
  enabled: t.Boolean(),
  lastStatus: t.Nullable(t.String()),
  lastError: t.Nullable(t.String()),
  lastSentAt: t.Nullable(t.String()),
  createdAt: t.String(),
})

const ErrorResponse = t.Object({ code: t.String(), message: t.String() })
const id = t.Object({ id: t.String({ maxLength: 64 }) })

/** Alert channels: where Scorci pings you when your agent needs you. */
export const alertRoutes = new Elysia({ prefix: "/alerts" })
  .use(requireAuth)
  .get(
    "/channels",
    { auth: true, response: { 200: t.Array(Channel), 401: ErrorResponse } },
    ({ user }) => listChannels(user.id)
  )
  .post(
    "/channels",
    {
      auth: true,
      body: t.Object({
        kind: Kind,
        label: t.Optional(t.String({ maxLength: 40 })),
        url: t.Optional(t.String({ maxLength: 500 })),
        botToken: t.Optional(t.String({ maxLength: 100 })),
        chatId: t.Optional(t.String({ maxLength: 32 })),
        signingSecret: t.Optional(t.String({ maxLength: 200 })),
        events: t.Optional(t.Array(Event, { maxItems: NOTIFY_EVENTS.length })),
      }),
      response: {
        200: Channel,
        400: ErrorResponse,
        401: ErrorResponse,
        404: ErrorResponse,
        409: ErrorResponse,
      },
    },
    async ({ user, body, status }) => {
      const result = await createChannel(user.id, body)
      if (!result.ok)
        return status(result.status, {
          code: "ALERT_CHANNEL",
          message: result.message,
        })
      return result.channel
    }
  )
  .patch(
    "/channels/:id",
    {
      auth: true,
      params: id,
      body: t.Object({
        enabled: t.Optional(t.Boolean()),
        label: t.Optional(t.String({ maxLength: 40 })),
        events: t.Optional(t.Array(Event, { maxItems: NOTIFY_EVENTS.length })),
      }),
      response: {
        200: Channel,
        400: ErrorResponse,
        401: ErrorResponse,
        404: ErrorResponse,
      },
    },
    async ({ user, params, body, status }) => {
      const result = await updateChannel(user.id, params.id, body)
      if (!result.ok)
        return status(result.status === 409 ? 400 : result.status, {
          code: "ALERT_CHANNEL",
          message: result.message,
        })
      return result.channel
    }
  )
  .delete(
    "/channels/:id",
    {
      auth: true,
      params: id,
      response: {
        200: t.Object({ deletedId: t.String() }),
        401: ErrorResponse,
        404: ErrorResponse,
      },
    },
    async ({ user, params, status }) => {
      const ok = await deleteChannel(user.id, params.id)
      if (!ok)
        return status(404, {
          code: "ALERT_CHANNEL",
          message: "Channel not found.",
        })
      return { deletedId: params.id }
    }
  )
  .post(
    "/channels/:id/test",
    {
      auth: true,
      params: id,
      response: {
        200: Channel,
        401: ErrorResponse,
        404: ErrorResponse,
        502: ErrorResponse,
      },
    },
    async ({ user, params, status }) => {
      const result = await sendTestAlert(user.id, params.id)
      if (!result.ok)
        return status(result.status, {
          code: "ALERT_TEST",
          message: result.message,
        })
      return result.channel
    }
  )
