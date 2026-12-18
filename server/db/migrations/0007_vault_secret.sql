CREATE TABLE "vault_secret" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"hosts" text NOT NULL,
	"sealed_value" text NOT NULL,
	"hint" text,
	"use_count" integer DEFAULT 0 NOT NULL,
	"last_used_at" timestamp,
	"last_used_host" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "vault_secret" ADD CONSTRAINT "vault_secret_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vault_secret_userId_idx" ON "vault_secret" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "vault_secret_userId_name_idx" ON "vault_secret" USING btree ("user_id","name");