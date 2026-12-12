ALTER TABLE orders ADD COLUMN is_dummy INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE seed_markers (
  key TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);
