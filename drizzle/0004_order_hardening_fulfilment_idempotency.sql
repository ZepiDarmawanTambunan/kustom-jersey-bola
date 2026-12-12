ALTER TABLE orders ADD COLUMN fulfilment_json TEXT;
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN idempotency_key TEXT;
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN submission_hash TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX orders_idempotency_key_unique ON orders (idempotency_key);
--> statement-breakpoint
CREATE INDEX orders_phone_created_idx ON orders (phone, created_at);
--> statement-breakpoint
CREATE INDEX orders_created_idx ON orders (created_at);
