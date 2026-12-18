CREATE TYPE "event_ticket"."ticket_tier_status" AS ENUM('ACTIVE', 'INACTIVE', 'SOLD_OUT');--> statement-breakpoint
CREATE TYPE "event_ticket"."order_status" AS ENUM('PENDING', 'PAID', 'EXPIRED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "event_ticket"."ticket_status" AS ENUM('VALID', 'CHECKED_IN', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "event_ticket"."checkin_status" AS ENUM('SUCCESS', 'ALREADY_CHECKED_IN', 'INVALID_TICKET', 'TICKET_CANCELLED', 'WRONG_EVENT', 'GATE_INACTIVE');--> statement-breakpoint
CREATE TABLE "event_ticket"."ticket_tiers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"name" varchar(100) NOT NULL,
	"description" text,
	"price" bigint NOT NULL,
	"total_quota" integer NOT NULL,
	"available_quota" integer NOT NULL,
	"sale_start_at" timestamp with time zone,
	"sale_end_at" timestamp with time zone,
	"status" "event_ticket"."ticket_tier_status" DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_ticket"."gates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"name" varchar(100) NOT NULL,
	"code" varchar(50) NOT NULL,
	"location" varchar(255),
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_ticket"."orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_code" varchar(50) NOT NULL,
	"user_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"idempotency_key" varchar(128) NOT NULL,
	"status" "event_ticket"."order_status" DEFAULT 'PENDING' NOT NULL,
	"total_amount" bigint NOT NULL,
	"payment_method" varchar(50),
	"payment_reference" varchar(128),
	"expires_at" timestamp with time zone NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_ticket"."order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"ticket_tier_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price" bigint NOT NULL,
	"subtotal" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_ticket"."tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_code" varchar(64) NOT NULL,
	"order_id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"ticket_tier_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"status" "event_ticket"."ticket_status" DEFAULT 'VALID' NOT NULL,
	"checked_in_at" timestamp with time zone,
	"checked_in_gate_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_ticket"."checkin_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"ticket_id" uuid,
	"ticket_tier_id" uuid,
	"gate_id" uuid NOT NULL,
	"scanned_by" uuid NOT NULL,
	"ticket_code" varchar(64) NOT NULL,
	"status" "event_ticket"."checkin_status" NOT NULL,
	"reason" varchar(255),
	"scanned_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_ticket"."ticket_tiers" ADD CONSTRAINT "ticket_tiers_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "event_ticket"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."gates" ADD CONSTRAINT "gates_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "event_ticket"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."orders" ADD CONSTRAINT "orders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "event_ticket"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."orders" ADD CONSTRAINT "orders_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "event_ticket"."events"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "event_ticket"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."order_items" ADD CONSTRAINT "order_items_ticket_tier_id_ticket_tiers_id_fk" FOREIGN KEY ("ticket_tier_id") REFERENCES "event_ticket"."ticket_tiers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."tickets" ADD CONSTRAINT "tickets_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "event_ticket"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."tickets" ADD CONSTRAINT "tickets_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "event_ticket"."order_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."tickets" ADD CONSTRAINT "tickets_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "event_ticket"."events"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."tickets" ADD CONSTRAINT "tickets_ticket_tier_id_ticket_tiers_id_fk" FOREIGN KEY ("ticket_tier_id") REFERENCES "event_ticket"."ticket_tiers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."tickets" ADD CONSTRAINT "tickets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "event_ticket"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."tickets" ADD CONSTRAINT "tickets_checked_in_gate_id_gates_id_fk" FOREIGN KEY ("checked_in_gate_id") REFERENCES "event_ticket"."gates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."checkin_audit_logs" ADD CONSTRAINT "checkin_audit_logs_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "event_ticket"."events"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."checkin_audit_logs" ADD CONSTRAINT "checkin_audit_logs_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "event_ticket"."tickets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."checkin_audit_logs" ADD CONSTRAINT "checkin_audit_logs_ticket_tier_id_ticket_tiers_id_fk" FOREIGN KEY ("ticket_tier_id") REFERENCES "event_ticket"."ticket_tiers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."checkin_audit_logs" ADD CONSTRAINT "checkin_audit_logs_gate_id_gates_id_fk" FOREIGN KEY ("gate_id") REFERENCES "event_ticket"."gates"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_ticket"."checkin_audit_logs" ADD CONSTRAINT "checkin_audit_logs_scanned_by_users_id_fk" FOREIGN KEY ("scanned_by") REFERENCES "event_ticket"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_ticket_tiers_event_name" ON "event_ticket"."ticket_tiers" USING btree ("event_id","name");--> statement-breakpoint
CREATE INDEX "idx_ticket_tiers_event_status" ON "event_ticket"."ticket_tiers" USING btree ("event_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_gates_event_code" ON "event_ticket"."gates" USING btree ("event_id","code");--> statement-breakpoint
CREATE INDEX "idx_gates_event_active" ON "event_ticket"."gates" USING btree ("event_id","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_orders_code" ON "event_ticket"."orders" USING btree ("order_code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_orders_user_idempotency_key" ON "event_ticket"."orders" USING btree ("user_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "idx_orders_event_status_created" ON "event_ticket"."orders" USING btree ("event_id","status","created_at");--> statement-breakpoint
CREATE INDEX "idx_orders_user_created" ON "event_ticket"."orders" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_orders_status_expires" ON "event_ticket"."orders" USING btree ("status","expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_order_items_order_tier" ON "event_ticket"."order_items" USING btree ("order_id","ticket_tier_id");--> statement-breakpoint
CREATE INDEX "idx_order_items_tier_id" ON "event_ticket"."order_items" USING btree ("ticket_tier_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_tickets_code" ON "event_ticket"."tickets" USING btree ("ticket_code");--> statement-breakpoint
CREATE INDEX "idx_tickets_order_id" ON "event_ticket"."tickets" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "idx_tickets_order_item_id" ON "event_ticket"."tickets" USING btree ("order_item_id");--> statement-breakpoint
CREATE INDEX "idx_tickets_user_created" ON "event_ticket"."tickets" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_tickets_event_status_created" ON "event_ticket"."tickets" USING btree ("event_id","status","created_at");--> statement-breakpoint
CREATE INDEX "idx_tickets_event_tier_status" ON "event_ticket"."tickets" USING btree ("event_id","ticket_tier_id","status");--> statement-breakpoint
CREATE INDEX "idx_tickets_event_gate" ON "event_ticket"."tickets" USING btree ("event_id","checked_in_gate_id");--> statement-breakpoint
CREATE INDEX "idx_checkin_logs_event_scanned" ON "event_ticket"."checkin_audit_logs" USING btree ("event_id","scanned_at");--> statement-breakpoint
CREATE INDEX "idx_checkin_logs_event_status_scanned" ON "event_ticket"."checkin_audit_logs" USING btree ("event_id","status","scanned_at");--> statement-breakpoint
CREATE INDEX "idx_checkin_logs_event_gate_scanned" ON "event_ticket"."checkin_audit_logs" USING btree ("event_id","gate_id","scanned_at");--> statement-breakpoint
CREATE INDEX "idx_checkin_logs_event_tier_scanned" ON "event_ticket"."checkin_audit_logs" USING btree ("event_id","ticket_tier_id","scanned_at");--> statement-breakpoint
CREATE INDEX "idx_checkin_logs_ticket_id" ON "event_ticket"."checkin_audit_logs" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "idx_checkin_logs_scanned_by" ON "event_ticket"."checkin_audit_logs" USING btree ("scanned_by");