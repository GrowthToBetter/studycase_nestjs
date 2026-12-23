CREATE TYPE "event_ticket"."export_status" AS ENUM('PROCESSING', 'COMPLETED', 'FAILED');--> statement-breakpoint
CREATE TYPE "event_ticket"."export_type" AS ENUM('ATTENDEES', 'CHECKIN_LOGS');--> statement-breakpoint
CREATE TABLE "event_ticket"."export_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requested_by" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"type" "event_ticket"."export_type" NOT NULL,
	"status" "event_ticket"."export_status" DEFAULT 'PROCESSING' NOT NULL,
	"filters" jsonb,
	"total_records" integer DEFAULT 0 NOT NULL,
	"content" text,
	"error_message" varchar(500),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_ticket"."export_jobs" ADD CONSTRAINT "export_jobs_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "event_ticket"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."export_jobs" ADD CONSTRAINT "export_jobs_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "event_ticket"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_export_jobs_requested_created" ON "event_ticket"."export_jobs" USING btree ("requested_by","created_at");--> statement-breakpoint
CREATE INDEX "idx_export_jobs_event_status" ON "event_ticket"."export_jobs" USING btree ("event_id","status");