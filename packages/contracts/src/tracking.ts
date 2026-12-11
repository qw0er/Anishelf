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
