import { workCandidate } from "@anishelf/anime-identification";
import type { IdentificationMetadata } from "../../modules/identification/public.js";
export function createIdentificationMetadata(
	metadata: Pick<
		import("../../modules/metadata/public.js").MetadataApi,
		"search"
	>,
): IdentificationMetadata {
	return {
		search: async (query, signal, options) => {
			const result = await metadata.search(
				{ query },
				{ signal, refresh: options?.refresh ?? false },
			);
			return result.data.items.map((work) =>
				workCandidate(work, result.snapshotId),
			);
		},
	};
}
