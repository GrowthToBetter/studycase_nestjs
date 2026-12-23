CREATE TYPE "event_ticket"."waitlist_status" AS ENUM('WAITING', 'NOTIFIED', 'CONVERTED', 'EXPIRED');--> statement-breakpoint
CREATE TABLE "event_ticket"."waitlist_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"ticket_tier_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"status" "event_ticket"."waitlist_status" DEFAULT 'WAITING' NOT NULL,
	"notified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_ticket"."waitlist_entries" ADD CONSTRAINT "waitlist_entries_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "event_ticket"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."waitlist_entries" ADD CONSTRAINT "waitlist_entries_ticket_tier_id_ticket_tiers_id_fk" FOREIGN KEY ("ticket_tier_id") REFERENCES "event_ticket"."ticket_tiers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."waitlist_entries" ADD CONSTRAINT "waitlist_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "event_ticket"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_waitlist_tier_user" ON "event_ticket"."waitlist_entries" USING btree ("ticket_tier_id","user_id");--> statement-breakpoint
CREATE INDEX "idx_waitlist_tier_status_created" ON "event_ticket"."waitlist_entries" USING btree ("ticket_tier_id","status","created_at");--> statement-breakpoint
CREATE INDEX "idx_waitlist_event_status" ON "event_ticket"."waitlist_entries" USING btree ("event_id","status");--> statement-breakpoint
CREATE INDEX "idx_waitlist_user_created" ON "event_ticket"."waitlist_entries" USING btree ("user_id","created_at");