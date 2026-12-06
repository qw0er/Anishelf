export const jackettPolicy = {
	requestIntervalMs: 10_000,
	requestTimeoutMs: 30_000,
	searchTimeoutMs: 90_000,
	slowSearchMs: 30_000,
	capabilitiesTtlMs: 15 * 60_000,
	pageTtlMs: 10 * 60_000,
	emptyPageTtlMs: 5 * 60_000,
	maximumKeywords: 4,
	maximumPagesPerKeyword: 3,
	historyPagesPerKeyword: 2,
	historyIntervalMs: 5 * 60_000,
} as const;
