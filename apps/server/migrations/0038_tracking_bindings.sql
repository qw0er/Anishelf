CREATE TABLE `tracking_bindings` (
	`source_key` text NOT NULL,
	`target_provider` text NOT NULL,
	`target_media_id` text NOT NULL,
	`episode_offset` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`source_key`, `target_provider`),
	CONSTRAINT "tracking_bindings_offset" CHECK("tracking_bindings"."episode_offset" >= -5000 AND "tracking_bindings"."episode_offset" <= 5000)
);
--> statement-breakpoint
CREATE INDEX `tracking_bindings_target` ON `tracking_bindings` (`target_provider`,`target_media_id`);