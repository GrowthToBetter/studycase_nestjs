ALTER TYPE "event_ticket"."ticket_status" ADD VALUE 'REVOKED';--> statement-breakpoint
ALTER TYPE "event_ticket"."checkin_status" ADD VALUE 'INVALID_QR' BEFORE 'TICKET_CANCELLED';--> statement-breakpoint
ALTER TYPE "event_ticket"."checkin_status" ADD VALUE 'TICKET_REVOKED' BEFORE 'WRONG_EVENT';--> statement-breakpoint
ALTER TYPE "event_ticket"."checkin_status" ADD VALUE 'WRONG_GATE' BEFORE 'GATE_INACTIVE';--> statement-breakpoint
CREATE TABLE "event_ticket"."refresh_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" varchar(128) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_ticket"."gate_staff_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gate_id" uuid NOT NULL,
	"staff_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_ticket"."gate_ticket_tiers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gate_id" uuid NOT NULL,
	"ticket_tier_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_ticket"."tickets" ADD COLUMN "qr_payload" varchar(255);--> statement-breakpoint
ALTER TABLE "event_ticket"."refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "event_ticket"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."gate_staff_assignments" ADD CONSTRAINT "gate_staff_assignments_gate_id_gates_id_fk" FOREIGN KEY ("gate_id") REFERENCES "event_ticket"."gates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."gate_staff_assignments" ADD CONSTRAINT "gate_staff_assignments_staff_id_users_id_fk" FOREIGN KEY ("staff_id") REFERENCES "event_ticket"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."gate_ticket_tiers" ADD CONSTRAINT "gate_ticket_tiers_gate_id_gates_id_fk" FOREIGN KEY ("gate_id") REFERENCES "event_ticket"."gates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."gate_ticket_tiers" ADD CONSTRAINT "gate_ticket_tiers_ticket_tier_id_ticket_tiers_id_fk" FOREIGN KEY ("ticket_tier_id") REFERENCES "event_ticket"."ticket_tiers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_refresh_tokens_hash" ON "event_ticket"."refresh_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "idx_refresh_tokens_user_id" ON "event_ticket"."refresh_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_refresh_tokens_expires_at" ON "event_ticket"."refresh_tokens" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_gate_staff_assignments_pair" ON "event_ticket"."gate_staff_assignments" USING btree ("gate_id","staff_id");--> statement-breakpoint
CREATE INDEX "idx_gate_staff_assignments_staff_id" ON "event_ticket"."gate_staff_assignments" USING btree ("staff_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_gate_ticket_tiers_pair" ON "event_ticket"."gate_ticket_tiers" USING btree ("gate_id","ticket_tier_id");--> statement-breakpoint
CREATE INDEX "idx_gate_ticket_tiers_tier_id" ON "event_ticket"."gate_ticket_tiers" USING btree ("ticket_tier_id");