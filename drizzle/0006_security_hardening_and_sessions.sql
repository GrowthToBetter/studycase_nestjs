ALTER TYPE "event_ticket"."user_role" ADD VALUE 'GATE_STAFF' BEFORE 'STAFF';--> statement-breakpoint
ALTER TABLE "event_ticket"."orders" ADD COLUMN "request_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "event_ticket"."refresh_tokens" ADD COLUMN "access_token_hash" varchar(128);--> statement-breakpoint
CREATE UNIQUE INDEX "uq_refresh_tokens_access_hash" ON "event_ticket"."refresh_tokens" USING btree ("access_token_hash");