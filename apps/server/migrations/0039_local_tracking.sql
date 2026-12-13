CREATE TABLE `local_tracking_entries` (
	`work_key` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`progress` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`title` text,
	CONSTRAINT "local_tracking_status" CHECK("local_tracking_entries"."status" IN ('watching', 'planned', 'completed', 'paused', 'dropped', 'rewatching')),
	CONSTRAINT "local_tracking_progress" CHECK("local_tracking_entries"."progress" BETWEEN 0 AND 9007199254740991)
);
--> statement-breakpoint
ALTER TABLE `tracking_connection` ADD `local_selected` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `tracking_connection` ADD `backend_generation` text;