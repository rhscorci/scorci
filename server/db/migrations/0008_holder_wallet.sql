CREATE TABLE "holder_wallet" (
	"user_id" text PRIMARY KEY NOT NULL,
	"address" text NOT NULL,
	"balance" text DEFAULT '0' NOT NULL,
	"checked_at" timestamp DEFAULT now() NOT NULL,
	"verified_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "holder_wallet" ADD CONSTRAINT "holder_wallet_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "holder_wallet_address_idx" ON "holder_wallet" USING btree ("address");