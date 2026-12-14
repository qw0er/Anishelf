import type { BindIdentity } from "../../../../identity/public.js";
import type {
	CachedMetadata,
	WorkDetails,
	WorkSummary,
} from "../domain/source-model.js";
import type { SourceMetadataApi } from "../ports.js";

function fields({
	reference,
	titles,
	year,
	episodeCount,
	format,
}: WorkSummary) {
	return { reference, titles, year, episodeCount, format };
}
function detail(value: CachedMetadata<WorkDetails>) {
	const { snapshotId, stale, refreshing, refreshError, data } = value;
	return {
		snapshotId,
		stale,
		refreshing,
		refreshError,
		data: { ...fields(data), startDate: data.startDate },
	};
}

/** Only raw provider observations can enter verification. Projected names would feed back into matching. */
export function verificationSource(
	source: Pick<
		SourceMetadataApi,
		"current" | "get" | "search" | "providers" | "resolveReference"
	>,
): Parameters<BindIdentity>[0] {
	return {
		resolveReference: source.resolveReference.bind(source),
		providers: () =>
			source
				.providers()
				.map(({ key, search, details }) => ({ key, search, details })),
		current(reference) {
			const value = source.current(reference);
			return value ? detail(value) : null;
		},
		async get(reference, options) {
			return detail(await source.get(reference, options));
		},
		async search(request, options) {
			const { snapshotId, stale, refreshing, refreshError, data } =
				await source.search(request, options);
			return {
				snapshotId,
				stale,
				refreshing,
				refreshError,
				data: { items: data.items.map(fields), hasNextPage: data.hasNextPage },
			};
		},
	};
}
