CREATE INDEX "idx_events_created_at" ON "event_ticket"."events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_orders_status_created" ON "event_ticket"."orders" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "idx_tickets_status_created" ON "event_ticket"."tickets" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "idx_checkin_logs_status_scanned" ON "event_ticket"."checkin_audit_logs" USING btree ("status","scanned_at");