CREATE TABLE `acquisition_manual_episode_sources` (
	`request_id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`content` blob NOT NULL,
	`plan` text NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `acquisition_requests`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "acquisition_manual_episode_source_kind" CHECK("acquisition_manual_episode_sources"."kind" IN ('magnet', 'bytes')),
	CONSTRAINT "acquisition_manual_episode_source_plan" CHECK(json_valid("acquisition_manual_episode_sources"."plan"))
);
--> statement-breakpoint
ALTER TABLE `acquisition_request_commands` ADD `fingerprint` text;