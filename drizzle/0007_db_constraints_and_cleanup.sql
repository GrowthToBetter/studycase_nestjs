DROP INDEX "event_ticket"."uq_users_token";--> statement-breakpoint
CREATE UNIQUE INDEX "uq_orders_payment_reference" ON "event_ticket"."orders" USING btree ("payment_reference") WHERE "event_ticket"."orders"."payment_reference" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "event_ticket"."users" DROP COLUMN "token";--> statement-breakpoint
ALTER TABLE "event_ticket"."events" ADD CONSTRAINT "chk_events_date_range" CHECK ("event_ticket"."events"."end_at" > "event_ticket"."events"."start_at");--> statement-breakpoint
ALTER TABLE "event_ticket"."ticket_tiers" ADD CONSTRAINT "chk_ticket_tiers_price_non_negative" CHECK ("event_ticket"."ticket_tiers"."price" >= 0);--> statement-breakpoint
ALTER TABLE "event_ticket"."ticket_tiers" ADD CONSTRAINT "chk_ticket_tiers_total_quota_positive" CHECK ("event_ticket"."ticket_tiers"."total_quota" >= 1);--> statement-breakpoint
ALTER TABLE "event_ticket"."ticket_tiers" ADD CONSTRAINT "chk_ticket_tiers_available_quota_bounds" CHECK ("event_ticket"."ticket_tiers"."available_quota" >= 0 AND "event_ticket"."ticket_tiers"."available_quota" <= "event_ticket"."ticket_tiers"."total_quota");--> statement-breakpoint
ALTER TABLE "event_ticket"."ticket_tiers" ADD CONSTRAINT "chk_ticket_tiers_sale_window" CHECK ("event_ticket"."ticket_tiers"."sale_start_at" IS NULL OR "event_ticket"."ticket_tiers"."sale_end_at" IS NULL OR "event_ticket"."ticket_tiers"."sale_end_at" > "event_ticket"."ticket_tiers"."sale_start_at");--> statement-breakpoint
ALTER TABLE "event_ticket"."orders" ADD CONSTRAINT "chk_orders_total_amount_non_negative" CHECK ("event_ticket"."orders"."total_amount" >= 0);--> statement-breakpoint
ALTER TABLE "event_ticket"."order_items" ADD CONSTRAINT "chk_order_items_quantity_positive" CHECK ("event_ticket"."order_items"."quantity" >= 1);--> statement-breakpoint
ALTER TABLE "event_ticket"."order_items" ADD CONSTRAINT "chk_order_items_unit_price_non_negative" CHECK ("event_ticket"."order_items"."unit_price" >= 0);--> statement-breakpoint
ALTER TABLE "event_ticket"."order_items" ADD CONSTRAINT "chk_order_items_subtotal_non_negative" CHECK ("event_ticket"."order_items"."subtotal" >= 0);