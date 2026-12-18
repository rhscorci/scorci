CREATE TABLE "human_help_request" (
	"id" text PRIMARY KEY NOT NULL,
	"desktop_id" text NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"reason" text,
	"page_url" text NOT NULL,
	"tab_key" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "human_help_request" ADD CONSTRAINT "human_help_request_desktop_id_desktop_id_fk" FOREIGN KEY ("desktop_id") REFERENCES "public"."desktop"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "human_help_request" ADD CONSTRAINT "human_help_request_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "human_help_request_desktopId_status_idx" ON "human_help_request" USING btree ("desktop_id","status");