CREATE SCHEMA IF NOT EXISTS "event_ticket";
--> statement-breakpoint
CREATE TYPE "event_ticket"."user_role" AS ENUM('ADMIN', 'ORGANIZER', 'STAFF', 'ATTENDEE');--> statement-breakpoint
CREATE TYPE "event_ticket"."event_status" AS ENUM('DRAFT', 'PUBLISHED', 'CANCELLED', 'COMPLETED');--> statement-breakpoint
CREATE TABLE "event_ticket"."users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(255) NOT NULL,
	"email" varchar(255) NOT NULL,
	"password" varchar(255) NOT NULL,
	"role" "event_ticket"."user_role" DEFAULT 'ATTENDEE' NOT NULL,
	"token" varchar(512),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_ticket"."events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizer_id" uuid NOT NULL,
	"title" varchar(255) NOT NULL,
	"description" text,
	"venue" varchar(255) NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"status" "event_ticket"."event_status" DEFAULT 'DRAFT' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_ticket"."events" ADD CONSTRAINT "events_organizer_id_users_id_fk" FOREIGN KEY ("organizer_id") REFERENCES "event_ticket"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_users_email" ON "event_ticket"."users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_users_token" ON "event_ticket"."users" USING btree ("token");--> statement-breakpoint
CREATE INDEX "idx_events_organizer_id" ON "event_ticket"."events" USING btree ("organizer_id");--> statement-breakpoint
CREATE INDEX "idx_events_status_start_at" ON "event_ticket"."events" USING btree ("status","start_at");