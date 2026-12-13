export const cloudTrackingCapabilities = {
	supportsRefresh: true,
	supportsBinding: true,
	supportsWatchingAutomation: true,
	targetIdentity: "provider",
	delivery: "queued",
} as const;

export const standaloneTrackingCapabilities = {
	supportsRefresh: false,
	supportsBinding: false,
	supportsWatchingAutomation: false,
	targetIdentity: "work",
	delivery: "immediate",
} as const;

export interface TrackingCapabilities {
	supportsRefresh: boolean;
	supportsBinding: boolean;
	supportsWatchingAutomation: boolean;
	targetIdentity: "work" | "provider";
	delivery: "immediate" | "queued";
}

export function acceptsTrackingSource(
	provider: {
		key: string;
		capabilities: Pick<TrackingCapabilities, "targetIdentity">;
	},
	source: string,
) {
	return (
		provider.capabilities.targetIdentity === "work" || provider.key === source
	);
}

/** Operation and list scope is independent of credential ownership. */
export function trackingScopeId(status?: {
	scopeId?: string | undefined;
	account: { id: string } | null;
}) {
	return status?.scopeId ?? status?.account?.id ?? null;
}

/** Projects a tracking service's cumulative progress onto the source work. */
export function sourceEpisodeProgress(
	progress: number,
	offset: number,
	episodeCount?: number | null,
): number {
	if (offset === 0 || progress === 0) return progress;
	const sourceProgress = Math.max(0, progress - offset);
	return episodeCount && episodeCount > 0
		? Math.min(sourceProgress, episodeCount)
		: sourceProgress;
}
