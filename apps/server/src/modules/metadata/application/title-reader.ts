import type { CachedMetadata } from "../domain/model.js";
import type {
	MetadataCapabilities,
	SupplementSource,
} from "../domain/source-model.js";
import type { SourceMetadataApi } from "../ports.js";
import type { CapabilityReader } from "./enrichment.js";

/** Work details already cache title variants. Synchronous projections and async enrichment share that snapshot. */
export function createTitleReader(source: Pick<SourceMetadataApi, "current">) {
	function current(
		identity: SupplementSource,
	): CachedMetadata<MetadataCapabilities["titles"]> | null {
		const snapshot = source.current(identity.reference);
		if (
			!snapshot ||
			snapshot.stale ||
			snapshot.refreshing ||
			snapshot.refreshError
		)
			return null;
		return {
			...snapshot,
			data: { source: identity, titles: snapshot.data.titles },
		};
	}
	const read: CapabilityReader<"titles"> = async (plan, options) => {
		const identity = await plan.resolve(
			options.signal ?? new AbortController().signal,
		);
		return identity ? current(identity) : null;
	};
	return { current, read };
}
