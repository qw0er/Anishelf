export const metadataDefaults = {
	nameVerificationVersion: "names-evidence-v2",
	nameVerificationTimeoutMs: 75_000,
	titleMaximumPending: 50,
	titleRequestTimeoutMs: 120_000,
	titleMissingRetryMs: 15 * 60_000,
	titleFailureRetryMs: 60_000,
	projectionVersion: "metadata-v1",
	relationsProjectionVersion: "all-media-v1",
	searchFreshMs: 24 * 60 * 60 * 1000,
	emptySearchFreshMs: 15 * 60 * 1000,
	detailFreshMs: 24 * 60 * 60 * 1000,
	finishedFreshMs: 7 * 24 * 60 * 60 * 1000,
	episodesFreshMs: 12 * 60 * 60 * 1000,
	finishedEpisodesFreshMs: 30 * 24 * 60 * 60 * 1000,
	emptyEpisodesFreshMs: 24 * 60 * 60 * 1000,
	airingFreshMs: 6 * 60 * 60 * 1000,
	relationsFreshMs: 7 * 24 * 60 * 60 * 1000,
	nameEvidenceFreshMs: 24 * 60 * 60 * 1000,
	nameEvidenceMaximumEntries: 500,
	searchKeys: 1000,
	snapshots: 2000,
	maximumPending: 100,
	requestTimeoutMs: 30_000,
	artworkMaximumBytes: 5 * 1024 * 1024,
	artworkBudgetBytes: 256 * 1024 * 1024,
	artworkBannerWidth: 1440,
} as const;

export const bannerArtworkVariant = `webp-${metadataDefaults.artworkBannerWidth}-v1`;

export function detailFreshnessMs(status: string | null): number {
	if (status === "FINISHED") return metadataDefaults.finishedFreshMs;
	return metadataDefaults.detailFreshMs;
}
