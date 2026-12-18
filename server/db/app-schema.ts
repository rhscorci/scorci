import { relations } from "drizzle-orm"
import {
  pgTable,
  text,
  timestamp,
  boolean,
  index,
  integer,
  uniqueIndex,
} from "drizzle-orm/pg-core"

import { user } from "./auth-schema"

export const desktop = pgTable(
  "desktop",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "cascade" }),
    sandboxId: text("sandbox_id"),
    templateId: text("template_id").default("base").notNull(),
    status: text("status").default("stopped").notNull(),
    vncUrl: text("vnc_url"),
    takeoverActive: boolean("takeover_active").default(false).notNull(),
    takeoverByUserId: text("takeover_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    sharedWithOrg: boolean("shared_with_org").default(true).notNull(),
    lastActiveAt: timestamp("last_active_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("desktop_userId_idx").on(table.userId)]
)

export const desktopAuditLog = pgTable(
  "desktop_audit_log",
  {
    id: text("id").primaryKey(),
    desktopId: text("desktop_id")
      .notNull()
      .references(() => desktop.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    actor: text("actor").notNull(),
    tool: text("tool").notNull(),
    summary: text("summary").notNull(),
    status: text("status").default("ok").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("desktop_audit_log_desktopId_idx").on(table.desktopId),
    index("desktop_audit_log_userId_idx").on(table.userId),
  ]
)

export const humanHelpRequest = pgTable(
  "human_help_request",
  {
    id: text("id").primaryKey(),
    desktopId: text("desktop_id")
      .notNull()
      .references(() => desktop.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    reason: text("reason"),
    pageUrl: text("page_url").notNull(),
    tabKey: text("tab_key").notNull(),
    status: text("status").default("pending").notNull(),
    resolutionNote: text("resolution_note"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    index("human_help_request_desktopId_status_idx").on(
      table.desktopId,
      table.status
    ),
  ]
)

export const desktopSnapshot = pgTable(
  "desktop_snapshot",
  {
    id: text("id").primaryKey(),
    desktopId: text("desktop_id")
      .notNull()
      .references(() => desktop.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    e2bSnapshotId: text("e2b_snapshot_id").notNull(),
    sourceSandboxId: text("source_sandbox_id"),
    mode: text("mode").default("full").notNull(),
    status: text("status").default("ready").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("desktop_snapshot_desktopId_idx").on(table.desktopId),
    index("desktop_snapshot_userId_idx").on(table.userId),
  ]
)

/** Where alerts go: Telegram, Slack, Discord or a signed webhook. */
export const notificationChannel = pgTable(
  "notification_channel",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    label: text("label").notNull(),
    /** Masked, safe to show: "Chat …4321", "hooks.slack.com". */
    display: text("display").notNull(),
    /** Sealed JSON of the full target (tokens, URLs, signing secret). */
    sealedTarget: text("sealed_target").notNull(),
    /** Comma-separated NotifyEvent names. */
    events: text("events").notNull(),
    enabled: boolean("enabled").default(true).notNull(),
    lastStatus: text("last_status"),
    lastError: text("last_error"),
    lastSentAt: timestamp("last_sent_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("notification_channel_userId_idx").on(table.userId)]
)

/** Vault: secrets the server fills into pages; the agent only knows names. */
export const vaultSecret = pgTable(
  "vault_secret",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    /** Comma-separated hostnames where this secret may be filled. */
    hosts: text("hosts").notNull(),
    /** Sealed JSON of the SecretValue. */
    sealedValue: text("sealed_value").notNull(),
    /** Shown to the owner only, e.g. the login's username. */
    hint: text("hint"),
    useCount: integer("use_count").default(0).notNull(),
    lastUsedAt: timestamp("last_used_at"),
    lastUsedHost: text("last_used_host"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("vault_secret_userId_idx").on(table.userId),
    uniqueIndex("vault_secret_userId_name_idx").on(table.userId, table.name),
  ]
)

export const desktopRelations = relations(desktop, ({ one, many }) => ({
  user: one(user, {
    fields: [desktop.userId],
    references: [user.id],
  }),
  takeoverByUser: one(user, {
    fields: [desktop.takeoverByUserId],
    references: [user.id],
    relationName: "desktop_takeover_user",
  }),
  auditLogs: many(desktopAuditLog),
  snapshots: many(desktopSnapshot),
  helpRequests: many(humanHelpRequest),
}))

export const desktopAuditLogRelations = relations(
  desktopAuditLog,
  ({ one }) => ({
    desktop: one(desktop, {
      fields: [desktopAuditLog.desktopId],
      references: [desktop.id],
    }),
    user: one(user, {
      fields: [desktopAuditLog.userId],
      references: [user.id],
    }),
  })
)

export const humanHelpRequestRelations = relations(
  humanHelpRequest,
  ({ one }) => ({
    desktop: one(desktop, {
      fields: [humanHelpRequest.desktopId],
      references: [desktop.id],
    }),
    user: one(user, {
      fields: [humanHelpRequest.userId],
      references: [user.id],
    }),
  })
)

export const desktopSnapshotRelations = relations(
  desktopSnapshot,
  ({ one }) => ({
    desktop: one(desktop, {
      fields: [desktopSnapshot.desktopId],
      references: [desktop.id],
    }),
    user: one(user, {
      fields: [desktopSnapshot.userId],
      references: [user.id],
    }),
  })
)

/** A wallet a user proved they own (signed message), used for the $SCRC holder unlock. One wallet per account. */
export const holderWallet = pgTable(
  "holder_wallet",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    address: text("address").notNull(),
    /** Last token balance read from the chain, in base units (decimal string). */
    balance: text("balance").default("0").notNull(),
    checkedAt: timestamp("checked_at").defaultNow().notNull(),
    verifiedAt: timestamp("verified_at").defaultNow().notNull(),
  },
  (table) => [uniqueIndex("holder_wallet_address_idx").on(table.address)]
)

/** A copy of the user's desktop started from a checkpoint, run alongside the main one (Fork & parallel). */
export const desktopWorker = pgTable(
  "desktop_worker",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The main desktop this worker was forked from. */
    desktopId: text("desktop_id")
      .notNull()
      .references(() => desktop.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    task: text("task"),
    sandboxId: text("sandbox_id"),
    vncUrl: text("vnc_url"),
    /** starting | running | stopped | error */
    status: text("status").default("starting").notNull(),
    /** The checkpoint it started from (user-saved), if any. */
    fromSnapshotId: text("from_snapshot_id"),
    /** A temporary E2B snapshot made just for this fork; deleted when the worker stops. */
    tempTemplateId: text("temp_template_id"),
    error: text("error"),
    lastActiveAt: timestamp("last_active_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    endedAt: timestamp("ended_at"),
  },
  (table) => [
    index("desktop_worker_userId_idx").on(table.userId),
    index("desktop_worker_desktopId_idx").on(table.desktopId),
  ]
)

/** A note the person watching sends to the agent while it works (Steer live). Delivered with the agent's next tool result. */
export const steerMessage = pgTable(
  "steer_message",
  {
    id: text("id").primaryKey(),
    desktopId: text("desktop_id")
      .notNull()
      .references(() => desktop.id, { onDelete: "cascade" }),
    /** null = the main desktop's agent; otherwise one worker. */
    workerId: text("worker_id"),
    authorUserId: text("author_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    deliveredAt: timestamp("delivered_at"),
    /** What the agent answered with steer_reply. */
    reply: text("reply"),
    repliedAt: timestamp("replied_at"),
  },
  (table) => [index("steer_message_desktopId_idx").on(table.desktopId)]
)

/** One working session of a desktop or worker, from first tool call to pause/stop (Replay + run report). */
export const desktopRun = pgTable(
  "desktop_run",
  {
    id: text("id").primaryKey(),
    desktopId: text("desktop_id")
      .notNull()
      .references(() => desktop.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    workerId: text("worker_id"),
    title: text("title"),
    steps: integer("steps").default(0).notNull(),
    shareToken: text("share_token"),
    startedAt: timestamp("started_at").defaultNow().notNull(),
    lastStepAt: timestamp("last_step_at").defaultNow().notNull(),
    endedAt: timestamp("ended_at"),
  },
  (table) => [
    index("desktop_run_desktopId_idx").on(table.desktopId),
    uniqueIndex("desktop_run_share_idx").on(table.shareToken),
  ]
)

/** One step of a run: the tool call and a small JPEG of the screen right after it. */
export const replayFrame = pgTable(
  "replay_frame",
  {
    id: text("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => desktopRun.id, { onDelete: "cascade" }),
    step: integer("step").notNull(),
    tool: text("tool").notNull(),
    summary: text("summary").notNull(),
    status: text("status").default("ok").notNull(),
    /** File name under REPLAY_DIR/<runId>/, null when no frame could be taken. */
    file: text("file"),
    bytes: integer("bytes").default(0).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("replay_frame_runId_idx").on(table.runId)]
)
