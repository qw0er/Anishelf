DROP INDEX `acquisition_candidates_work`;--> statement-breakpoint
ALTER TABLE `acquisition_candidates` ADD `retired_at` integer;--> statement-breakpoint
CREATE INDEX `acquisition_candidates_work` ON `acquisition_candidates` (`work_key`,`retired_at`);