ALTER TABLE `acquisition_candidates` ADD `recorded_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `acquisition_request_commands` ADD `created_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `catalog_operations` ADD `created_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `catalog_reviews` ADD `decision_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `tracking_commands` ADD `created_at` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
UPDATE acquisition_candidates SET recorded_at = COALESCE(published_at, unixepoch() * 1000);
--> statement-breakpoint
UPDATE acquisition_request_commands SET created_at = COALESCE(
  (SELECT updated_at FROM acquisition_requests WHERE id = request_id), unixepoch() * 1000
);
--> statement-breakpoint
UPDATE catalog_operations SET created_at = unixepoch() * 1000;
--> statement-breakpoint
UPDATE catalog_reviews SET decision_at = unixepoch() * 1000 WHERE decision <> 'pending';
--> statement-breakpoint
UPDATE tracking_commands SET created_at = COALESCE(
  (SELECT updated_at FROM tracking_operations WHERE id = operation_id), unixepoch() * 1000
);
--> statement-breakpoint
CREATE TRIGGER catalog_review_decision_time
AFTER UPDATE OF decision ON catalog_reviews
WHEN NEW.decision <> OLD.decision
BEGIN
  UPDATE catalog_reviews SET decision_at = unixepoch() * 1000 WHERE id = NEW.id;
END;
