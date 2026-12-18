CREATE TABLE "desktop" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"sandbox_id" text,
	"template_id" text DEFAULT 'base' NOT NULL,
	"status" text DEFAULT 'stopped' NOT NULL,
	"vnc_url" text,
	"mcp_token_hash" text,
	"mcp_token_prefix" text,
	"last_active_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "desktop_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
ALTER TABLE "desktop" ADD CONSTRAINT "desktop_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "desktop_userId_idx" ON "desktop" USING btree ("user_id");