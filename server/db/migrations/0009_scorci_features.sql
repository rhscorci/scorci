CREATE TABLE "desktop_run" (
	"id" text PRIMARY KEY NOT NULL,
	"desktop_id" text NOT NULL,
	"user_id" text NOT NULL,
	"worker_id" text,
	"title" text,
	"steps" integer DEFAULT 0 NOT NULL,
	"share_token" text,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"last_step_at" timestamp DEFAULT now() NOT NULL,
	"ended_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "desktop_worker" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"desktop_id" text NOT NULL,
	"label" text NOT NULL,
	"task" text,
	"sandbox_id" text,
	"vnc_url" text,
	"status" text DEFAULT 'starting' NOT NULL,
	"from_snapshot_id" text,
	"temp_template_id" text,
	"error" text,
	"last_active_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"ended_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "replay_frame" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"step" integer NOT NULL,
	"tool" text NOT NULL,
	"summary" text NOT NULL,
	"status" text DEFAULT 'ok' NOT NULL,
	"file" text,
	"bytes" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "steer_message" (
	"id" text PRIMARY KEY NOT NULL,
	"desktop_id" text NOT NULL,
	"worker_id" text,
	"author_user_id" text NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"delivered_at" timestamp,
	"reply" text,
	"replied_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "desktop_run" ADD CONSTRAINT "desktop_run_desktop_id_desktop_id_fk" FOREIGN KEY ("desktop_id") REFERENCES "public"."desktop"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "desktop_run" ADD CONSTRAINT "desktop_run_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "desktop_worker" ADD CONSTRAINT "desktop_worker_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "desktop_worker" ADD CONSTRAINT "desktop_worker_desktop_id_desktop_id_fk" FOREIGN KEY ("desktop_id") REFERENCES "public"."desktop"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "replay_frame" ADD CONSTRAINT "replay_frame_run_id_desktop_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."desktop_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "steer_message" ADD CONSTRAINT "steer_message_desktop_id_desktop_id_fk" FOREIGN KEY ("desktop_id") REFERENCES "public"."desktop"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "steer_message" ADD CONSTRAINT "steer_message_author_user_id_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "desktop_run_desktopId_idx" ON "desktop_run" USING btree ("desktop_id");--> statement-breakpoint
CREATE UNIQUE INDEX "desktop_run_share_idx" ON "desktop_run" USING btree ("share_token");--> statement-breakpoint
CREATE INDEX "desktop_worker_userId_idx" ON "desktop_worker" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "desktop_worker_desktopId_idx" ON "desktop_worker" USING btree ("desktop_id");--> statement-breakpoint
CREATE INDEX "replay_frame_runId_idx" ON "replay_frame" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "steer_message_desktopId_idx" ON "steer_message" USING btree ("desktop_id");