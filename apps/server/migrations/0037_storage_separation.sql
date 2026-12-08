SELECT count(anishelf_stage_legacy_cache('metadata_snapshots', json_object(
	'id', id, 'key', key, 'kind', kind, 'fetched_at', fetched_at, 'expires_at', expires_at,
	'accessed_at', accessed_at, 'failure_present', failure_present, 'failure_code', failure_code,
	'failure_message', failure_message, 'failure_retry_at', failure_retry_at, 'data', data
))) FROM (
	SELECT id, key, kind, fetched_at, expires_at, accessed_at,
		failure_present, failure_code, failure_message, failure_retry_at, data
	FROM `metadata_snapshots`
	WHERE `kind` IN ('detail', 'relations')
		OR `id` IN (SELECT `snapshot_id` FROM `metadata_pins`)
		OR `id` IN (SELECT `snapshot_id` FROM `catalog_provider_links`)
	ORDER BY `accessed_at` DESC, `fetched_at` DESC
	LIMIT 4000
);--> statement-breakpoint
SELECT count(anishelf_stage_legacy_cache('metadata_works', json_object(
	'key', key, 'provider', provider, 'provider_id', provider_id, 'provider_title', provider_title,
	'titles', titles, 'format', format, 'year', year, 'episode_count', episode_count,
	'status', status, 'next_airing_episode', next_airing_episode, 'next_airing_at', next_airing_at,
	'cover_url', cover_url, 'fetched_at', fetched_at, 'detail', detail, 'detail_snapshot_id', detail_snapshot_id
))) FROM `metadata_works`;--> statement-breakpoint
SELECT count(anishelf_stage_legacy_cache('acquisition_feeds', json_object(
	'revision', revision, 'id', id, 'url', url, 'etag', etag, 'last_modified', last_modified,
	'checked_at', checked_at, 'next_attempt_at', next_attempt_at, 'failures', failures, 'error', error
))) FROM `acquisition_feeds`;--> statement-breakpoint
SELECT count(anishelf_stage_legacy_cache('acquisition_feeds_entries', json_object(
	'row_id', row_id, 'parent_id', parent_id, 'ordinal_index', ordinal_index, 'id', id,
	'observation_id', observation_id, 'seeders', seeders, 'seeders_observed_at', seeders_observed_at,
	'title', title, 'published_at', published_at, 'download_url', download_url, 'hash', hash
))) FROM `acquisition_feeds_entries`;--> statement-breakpoint
SELECT count(anishelf_stage_legacy_cache('acquisition_source_snapshots', json_object(
	'id', id, 'snapshot', snapshot
))) FROM `acquisition_sources` WHERE `snapshot` IS NOT NULL;--> statement-breakpoint
SELECT count(anishelf_stage_legacy_cache('acquisition_candidates', json_object(
	'id', id, 'work_key', work_key, 'entry_id', entry_id, 'title', title, 'episode', episode,
	'status', status, 'version', version, 'snapshot_id', snapshot_id, 'published_at', published_at,
	'chosen', chosen, 'selection', selection
))) FROM `acquisition_candidates` WHERE `retired_at` IS NULL;--> statement-breakpoint
SELECT count(anishelf_stage_legacy_cache('acquisition_candidates_reasons', json_object(
	'parent_id', parent_id, 'value', value
))) FROM (
	SELECT parent_id, value FROM `acquisition_candidates_reasons` ORDER BY `parent_id`, `ordinal_index`
);--> statement-breakpoint
SELECT count(anishelf_stage_legacy_cache('acquisition_source_downloads', json_object(
	'id', id, 'source_id', source_id, 'generation', generation, 'descriptor', descriptor
))) FROM (
	SELECT id, source_id, generation, descriptor
	FROM `acquisition_source_downloads`
	ORDER BY rowid DESC
	LIMIT 10000
);--> statement-breakpoint
CREATE TABLE `__new_catalog_associations` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`episode_id` text NOT NULL,
	`raw_numbers` text DEFAULT '[]' NOT NULL,
	`reason` text NOT NULL,
	`operation_key` text NOT NULL,
	`offset` integer NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `media_sources`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`episode_id`) REFERENCES `catalog_episodes`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "catalog_associations_raw_numbers" CHECK(json_valid("__new_catalog_associations"."raw_numbers"))
);
--> statement-breakpoint
INSERT INTO `__new_catalog_associations`("id", "source_id", "episode_id", "raw_numbers", "reason", "operation_key", "offset")
SELECT
	"id",
	"source_id",
	"episode_id",
	COALESCE(
		(SELECT json_group_array("value") FROM (
			SELECT "value" FROM `catalog_associations_raw_numbers`
			WHERE `parent_id` = `catalog_associations`.`id`
			ORDER BY `ordinal_index`
		)),
		'[]'
	),
	"reason",
	"operation_key",
	"offset"
FROM `catalog_associations`;--> statement-breakpoint
DROP TABLE `catalog_associations`;--> statement-breakpoint
ALTER TABLE `__new_catalog_associations` RENAME TO `catalog_associations`;--> statement-breakpoint
CREATE UNIQUE INDEX `catalog_source_episode` ON `catalog_associations` (`source_id`,`episode_id`);--> statement-breakpoint
CREATE INDEX `catalog_episode_sources` ON `catalog_associations` (`episode_id`);--> statement-breakpoint
CREATE TABLE `__new_preparation_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`execution_plan_id` text NOT NULL,
	`profile_id` text NOT NULL,
	`profile_fingerprint` text NOT NULL,
	`filename` text NOT NULL,
	`extended_snapshot` text NOT NULL,
	`origin` text DEFAULT 'manual' NOT NULL,
	`preset_id` text,
	`preset_fingerprint` text,
	`status` text NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `media_sources`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "preparation_snapshot" CHECK(json_valid("__new_preparation_tasks"."extended_snapshot")),
	CONSTRAINT "preparation_tasks_status_0" CHECK("__new_preparation_tasks"."status" IN ('queued', 'processing', 'cancelling', 'ready'))
);
--> statement-breakpoint
INSERT INTO `__new_preparation_tasks`("id", "source_id", "execution_plan_id", "profile_id", "profile_fingerprint", "filename", "extended_snapshot", "origin", "preset_id", "preset_fingerprint", "status", "created_at_ms", "updated_at_ms")
SELECT
	"id",
	"source_id",
	"execution_plan_id",
	"profile_id",
	"profile_fingerprint",
	"filename",
	COALESCE(
		"extended_snapshot",
		json_object(
			'version', "snapshot_version",
			'mode', "snapshot_mode",
			'reasons', json_object('video', "snapshot_reasons_video", 'audio', "snapshot_reasons_audio"),
			'videoStreamIndex', "snapshot_video_stream_index",
			'audioStreamIndices', COALESCE(
				(SELECT json_group_array("value") FROM (
					SELECT "value" FROM `preparation_tasks_snapshot_audio_stream_indices`
					WHERE `parent_id` = `preparation_tasks`.`id`
					ORDER BY `ordinal_index`
				)),
				json('[]')
			),
			'plan', json_object(
				'container', "snapshot_plan_container",
				'outputFormat', "snapshot_plan_output_format",
				'video', json_object('action', "snapshot_plan_video_action"),
				'audio', json_object('action', "snapshot_plan_audio_action"),
				'filters', COALESCE(
					(SELECT json_group_array("value") FROM (
						SELECT "value" FROM `preparation_tasks_snapshot_plan_filters`
						WHERE `parent_id` = `preparation_tasks`.`id`
						ORDER BY `ordinal_index`
					)),
					json('[]')
				)
			)
		)
	),
	"origin",
	"preset_id",
	"preset_fingerprint",
	"status",
	"created_at_ms",
	"updated_at_ms"
FROM `preparation_tasks`
WHERE "status" IN ('queued', 'processing', 'cancelling', 'ready');--> statement-breakpoint
DROP TABLE `preparation_tasks`;--> statement-breakpoint
ALTER TABLE `__new_preparation_tasks` RENAME TO `preparation_tasks`;--> statement-breakpoint
CREATE UNIQUE INDEX `preparation_tasks_execution_plan_id_unique` ON `preparation_tasks` (`execution_plan_id`);--> statement-breakpoint
CREATE INDEX `preparation_queue` ON `preparation_tasks` (`status`,`updated_at_ms`,`id`);--> statement-breakpoint
CREATE INDEX `preparation_source` ON `preparation_tasks` (`source_id`);--> statement-breakpoint
CREATE TABLE `__new_catalog_provider_links` (
	`work_id` text PRIMARY KEY NOT NULL,
	`metadata_work_id` text NOT NULL,
	`snapshot_id` text NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `catalog_works`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
INSERT INTO `__new_catalog_provider_links`("work_id", "metadata_work_id", "snapshot_id") SELECT "work_id", "metadata_work_id", "snapshot_id" FROM `catalog_provider_links`;--> statement-breakpoint
DROP TABLE `catalog_provider_links`;--> statement-breakpoint
ALTER TABLE `__new_catalog_provider_links` RENAME TO `catalog_provider_links`;--> statement-breakpoint
CREATE UNIQUE INDEX `catalog_metadata_identity` ON `catalog_provider_links` (`metadata_work_id`);--> statement-breakpoint
CREATE TABLE `__new_catalog_reviews` (
	`decision_at` integer DEFAULT 0 NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`available` integer NOT NULL,
	`revision` integer NOT NULL,
	`decision` text NOT NULL,
	`decision_origin` text DEFAULT 'legacy' NOT NULL,
	`acquisition` text,
	`reason` text,
	`identification_fingerprint` text,
	FOREIGN KEY (`id`) REFERENCES `media_sources`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "catalog_reviews_available_0" CHECK("__new_catalog_reviews"."available" IN (0, 1)),
	CONSTRAINT "catalog_reviews_revision_0" CHECK("__new_catalog_reviews"."revision" >= 0),
	CONSTRAINT "catalog_reviews_decision_0" CHECK("__new_catalog_reviews"."decision" IN ('pending', 'confirmed', 'rejected'))
);
--> statement-breakpoint
INSERT INTO `__new_catalog_reviews`("decision_at", "id", "available", "revision", "decision", "decision_origin", "acquisition", "reason", "identification_fingerprint") SELECT "decision_at", "id", "available", "revision", "decision", "decision_origin", "acquisition", "reason", "identification_fingerprint" FROM `catalog_reviews`;--> statement-breakpoint
DROP TABLE `catalog_reviews`;--> statement-breakpoint
ALTER TABLE `__new_catalog_reviews` RENAME TO `catalog_reviews`;--> statement-breakpoint
CREATE INDEX `catalog_reviews_decision` ON `catalog_reviews` (`decision`,`id`);--> statement-breakpoint
CREATE TRIGGER `catalog_review_decision_time`
AFTER UPDATE OF `decision` ON `catalog_reviews`
WHEN NEW.`decision` <> OLD.`decision`
BEGIN
	UPDATE `catalog_reviews` SET `decision_at` = unixepoch() * 1000 WHERE `id` = NEW.`id`;
END;--> statement-breakpoint
DROP TABLE `acquisition_candidates`;--> statement-breakpoint
DROP TABLE `acquisition_request_commands`;--> statement-breakpoint
DROP TABLE `acquisition_feeds`;--> statement-breakpoint
DROP TABLE `acquisition_feeds_entries`;--> statement-breakpoint
DROP TABLE `acquisition_source_downloads`;--> statement-breakpoint
DROP TABLE `acquisition_candidates_reasons`;--> statement-breakpoint
DROP TABLE `catalog_operations`;--> statement-breakpoint
DROP TABLE `metadata_pins`;--> statement-breakpoint
DROP TABLE `metadata_snapshots`;--> statement-breakpoint
DROP TABLE `metadata_works`;--> statement-breakpoint
DROP TABLE `tracking_commands`;--> statement-breakpoint
DROP TABLE `catalog_associations_raw_numbers`;--> statement-breakpoint
DROP TABLE `catalog_operations_result_review_ids`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_evidence_inputs`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_evidence_inputs_elements`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_evidence_parts`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_evidence_raw_episodes`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_evidence_seasons`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_evidence_selected_episodes`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_evidence_title_sources`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_evidence_titles`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_evidence_years`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_proposals`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_proposals_candidate_assumptions`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_proposals_candidate_conflicts`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_proposals_candidate_identity_conflicts`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_proposals_candidate_identity_unresolved`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_proposals_candidate_reasons`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_proposals_candidate_work_title_variants`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_proposals_candidate_work_titles`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_proposals_mapping_numbering_anchors`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_proposals_mapping_reasons`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_proposals_mapping_targets`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_proposals_mapping_unresolved`;--> statement-breakpoint
DROP TABLE `catalog_reviews_result_unresolved`;--> statement-breakpoint
DROP TABLE `preparation_tasks_snapshot_audio_stream_indices`;--> statement-breakpoint
DROP TABLE `preparation_tasks_snapshot_plan_filters`;--> statement-breakpoint
DROP TABLE `preparation_tasks_snapshot_plan_video_filters`;--> statement-breakpoint
DROP TABLE `auth_sessions`;--> statement-breakpoint
DROP TABLE `media_access_links`;--> statement-breakpoint
ALTER TABLE `acquisition_subscriptions` DROP COLUMN `discovery`;--> statement-breakpoint
ALTER TABLE `acquisition_sources` DROP COLUMN `snapshot`;--> statement-breakpoint
DELETE FROM `playback_completions` WHERE `outcome_state` IN ('accepted', 'ignored');