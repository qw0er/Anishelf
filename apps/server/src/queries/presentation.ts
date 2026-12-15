import type { EpisodePlaybackTarget } from "../modules/catalog/public.js";
import type { WorkReference } from "../modules/metadata/public.js";
export function nextPlayback(target: EpisodePlaybackTarget | undefined) {
	if (!target) return null;
	const versions = target.versions;
	if (versions.length === 0) return null;
	const only = versions.length === 1 ? versions[0] : undefined;
	return {
		episodeId: target.episodeId,
		episodeNumber: target.number,
		versionCount: versions.length,
		fileId: only?.fileId ?? null,
		sourceVersion: only?.sourceVersion ?? null,
	};
}
/** Local posters stay on the catalog proxy; tracked posters use cached bytes when warm. */
export async function coverUrl(
	card: { localWorkId: string | null; reference: WorkReference },
	local: {
		hasCover: boolean;
		coverVersion: string | null;
		remoteCoverUrl: string | null;
	},
	artwork:
		| {
				cachedArtworkId(
					reference: WorkReference,
					kind: "cover",
				): Promise<string | null>;
		  }
		| undefined,
): Promise<string | null> {
	if (card.localWorkId && local.hasCover) {
		const version = local.coverVersion ? `?v=${local.coverVersion}` : "";
		return `/api/catalog/works/${encodeURIComponent(card.localWorkId)}/artwork/cover${version}`;
	}
	if (!local.remoteCoverUrl) return null;
	const cached = await artwork
		?.cachedArtworkId(card.reference, "cover")
		.catch(() => null);
	return cached ? `/api/metadata/artwork/${cached}` : local.remoteCoverUrl;
}
