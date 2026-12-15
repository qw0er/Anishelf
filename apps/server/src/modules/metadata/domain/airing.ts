interface AiringWindow {
	start: number;
	end: number;
}
export interface AiringRequest extends AiringWindow {
	keys: readonly string[];
	scope: string;
	revision: number | null;
}
export interface AiringObservation {
	mediaId: string;
	episode: number;
	airingAt: number;
}
interface AiringPage {
	page: number;
	hasNextPage: boolean;
	items: readonly AiringObservation[];
}
export type AiringPageReader = (
	keys: readonly string[],
	window: AiringWindow,
	page: number,
	signal: AbortSignal,
) => Promise<AiringPage>;

export interface AiringCoverage {
	state: "unsupported" | "missing" | "complete" | "stale";
	fetchedAt?: number;
	refreshing: boolean;
	failed: boolean;
	retryAt?: number;
}
export type Broadcast = Omit<AiringObservation, "mediaId"> & {
	fetchedAt: number;
};
export interface AiringRanges {
	supports(provider: string): boolean;
	readMany(request: AiringRequest): {
		rows: ReadonlyMap<string, readonly Broadcast[]>;
		coverage: ReadonlyMap<string, AiringCoverage>;
		refreshing: boolean;
		failed: boolean;
		fetchedAt?: number;
	};
	requestRefresh(
		request: AiringRequest,
		signal: AbortSignal,
		force?: boolean,
	): Promise<void>;
}

/** Reconcile a caller's hint without writing private data into the range cache. */
export function resolveBroadcasts(
	rows: readonly Broadcast[] | undefined,
	coveredAt: number | undefined,
	hint: Broadcast | undefined,
	window: AiringWindow,
): { broadcasts?: readonly Broadcast[]; airing?: Broadcast } {
	const cached = rows ? { broadcasts: rows } : {};
	if (
		!hint ||
		!Number.isSafeInteger(hint.episode) ||
		hint.episode < 1 ||
		!Number.isSafeInteger(hint.airingAt) ||
		hint.airingAt <= 0 ||
		!Number.isSafeInteger(hint.fetchedAt)
	)
		return cached;
	const inside = hint.airingAt >= window.start && hint.airingAt < window.end;
	if (
		coveredAt !== undefined &&
		hint.fetchedAt <= coveredAt &&
		(inside || rows)
	)
		return cached;
	if (!rows) return { airing: hint };
	const updated = rows.filter((row) => row.episode !== hint.episode);
	if (inside) updated.push(hint);
	return {
		broadcasts: updated.sort(
			(a, b) => a.airingAt - b.airingAt || a.episode - b.episode,
		),
	};
}
