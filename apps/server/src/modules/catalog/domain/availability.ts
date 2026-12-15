import { DomainError } from "../../../shared/errors.js";
import type { EpisodePlaybackTarget } from "./model.js";

export function isLocalCatalogUnavailable(error: unknown): boolean {
	return (
		error instanceof DomainError &&
		[
			"RESOURCE_ROOT_NOT_CONFIGURED",
			"RESOURCE_ROOT_UNAVAILABLE",
			"CATALOG_UNAVAILABLE",
		].includes(error.code)
	);
}

/** A broadcast needs one unambiguous episode. Preserve every version for selection. */
export function exactEpisodeTarget(
	targets: readonly EpisodePlaybackTarget[],
	episode: number,
): EpisodePlaybackTarget | undefined {
	const matches = targets.filter((target) => Number(target.number) === episode);
	return matches.length === 1 ? matches[0] : undefined;
}
