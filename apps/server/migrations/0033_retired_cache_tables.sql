DROP TABLE `tracking_list_cache`;--> statement-breakpoint
DROP TABLE `tracking_list_cache_entries`;--> statement-breakpoint
DROP TABLE `subtitle_assets`;--> statement-breakpoint
DROP TABLE `subtitle_font_assets`;--> statement-breakpoint
DROP TABLE `subtitle_font_sets`;--> statement-breakpoint
DROP TABLE `subtitle_font_sets_warnings`;
--> statement-breakpoint
DELETE FROM metadata_snapshots
WHERE kind IN ('search', 'airing')
  AND NOT EXISTS (SELECT 1 FROM metadata_pins WHERE snapshot_id = metadata_snapshots.id)
  AND NOT EXISTS (SELECT 1 FROM metadata_works WHERE detail_snapshot_id = metadata_snapshots.id)
  AND NOT EXISTS (SELECT 1 FROM catalog_provider_links WHERE snapshot_id = metadata_snapshots.id);
