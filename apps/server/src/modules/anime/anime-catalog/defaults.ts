export const catalogDefaults = {
	automaticMinimumScore: 70,
	automaticMinimumMargin: 10,
	maximumRows: 100,
	maximumTargets: 100,
	maximumEpisode: 10000,
	maximumPageSize: 50,
	maximumPreviews: 100,
	previewTtlMs: 15 * 60 * 1000,
	maximumRefreshes: 5,
	maximumRefreshFailures: 100,
} as const;
