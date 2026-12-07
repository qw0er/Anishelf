import type { Logger } from "pino";
import { DomainError } from "../../../../shared/errors.js";
import type { DeepReadonly } from "../../../../shared/policy.js";
import type { ResourceAccessApi } from "../../../resources/public.js";
import type {
	HistoryCandidate,
	HistoryCursor,
	HistoryItem,
	HistoryResult,
	PlaybackResumeTarget,
	ResolvedSource,
} from "../domain/model.js";
import type { PlaybackPolicy } from "../policy.js";
import type { HistoryContextResolver, PlaybackStore } from "../ports.js";

function parseCursor(cursor: string | undefined): HistoryCursor | undefined {
	if (!cursor) return undefined;
	const match = /^(0|[1-9][0-9]*):([A-Za-z0-9_-]{43})$/.exec(cursor);
	const viewedAtMs = Number(match?.[1]);
	const sourceId = match?.[2];
	if (!sourceId || !Number.isSafeInteger(viewedAtMs))
		throw new DomainError(
			"INVALID_REQUEST",
			"Invalid playback history cursor.",
		);
	return { viewedAtMs, sourceId };
}

export function createPlaybackHistory({
	sources,
	historyContext,
	policy,
	logger,
	repository,
	persist,
	assertEpoch,
}: {
	sources: Pick<
		ResourceAccessApi,
		"hasSnapshot" | "accessRevision" | "getScope" | "revalidateSource"
	>;
	historyContext?: HistoryContextResolver | undefined;
	policy: DeepReadonly<PlaybackPolicy>;
	logger: Logger;
	repository(): Pick<PlaybackStore, "listHistory">;
	persist<T>(operation: () => T): T;
	assertEpoch(epoch: number): void;
}) {
	async function historySource(
		candidate: HistoryCandidate,
		epoch: number,
	): Promise<ResolvedSource | null> {
		let source: ResolvedSource;
		try {
			source = await sources.revalidateSource({
				identity: { ...candidate.source, scopeId: candidate.source.rootId },
				accessRevision: epoch,
			});
		} catch (error) {
			assertEpoch(epoch);
			if (
				error instanceof DomainError &&
				[
					"RESOURCE_NOT_FOUND",
					"RESOURCE_ROOT_UNAVAILABLE",
					"RESOURCE_MISSING",
					"RESOURCE_UNREADABLE",
					"RESOURCE_ACCESS_DENIED",
					"PLAYBACK_CONFLICT",
				].includes(error.code)
			)
				return null;
			throw error;
		}
		assertEpoch(epoch);
		return source;
	}

	async function latestResume(): Promise<PlaybackResumeTarget | null> {
		if (!sources.hasSnapshot) return null;
		const epoch = sources.accessRevision;
		const scope = await sources.getScope();
		assertEpoch(epoch);
		// Check the newest record before checking resumability so finishing a file clears the shortcut.
		const [latest] = persist(() => repository().listHistory(scope.ids, 1));
		if (!latest) return null;
		const { positionMs, durationMs } = latest.progress;
		if (positionMs <= 0 || latest.progress.completed) {
			logger.debug(
				{
					event: "playback.latest_resume_skipped",
					sourceId: latest.progress.sourceId,
					positionMs,
					durationMs,
				},
				"Latest playback position is outside the resume range.",
			);
			return null;
		}
		const source = await historySource(latest, epoch);
		return source
			? {
					fileId: source.file.id,
					sourceVersion: source.identity.sourceVersion,
					positionMs,
				}
			: null;
	}

	async function history(
		limit = policy.historyLimit,
		view: "continue" | "recent" = "recent",
		cursor?: string,
	): Promise<HistoryResult> {
		if (
			!Number.isSafeInteger(limit) ||
			limit < 1 ||
			limit > policy.maximumListLimit
		)
			throw new DomainError("INVALID_REQUEST", "Invalid list limit.");
		const after = parseCursor(cursor);
		const scanLimit = cursor === undefined ? limit : limit + 1;
		const store = repository();
		if (!sources.hasSnapshot) return { availability: "unknown", items: [] };
		const epoch = sources.accessRevision;
		const scope = await sources.getScope();
		const items: HistoryItem[] = [];
		for (
			let offset = 0;
			items.length < scanLimit;
			offset += policy.candidateBatchSize
		) {
			assertEpoch(epoch);
			const candidates = persist(() =>
				store.listHistory(
					scope.ids,
					policy.candidateBatchSize,
					offset,
					view,
					after,
				),
			);
			for (const candidate of candidates) {
				const source = await historySource(candidate, epoch);
				if (!source) continue;
				items.push({ file: source.file, progress: candidate.progress });
				if (items.length === scanLimit) break;
			}
			if (candidates.length < policy.candidateBatchSize) break;
		}
		assertEpoch(epoch);
		let nextCursor: string | undefined;
		if (items.length > limit) {
			items.pop();
			const last = items.at(-1);
			if (last)
				nextCursor = `${last.progress.lastViewedAtMs}:${last.progress.sourceId}`;
		}
		if (historyContext && items.length > 0) {
			try {
				const resolved = await historyContext.resolveAnime(
					items.map((item) => item.file.id),
				);
				for (const item of items) {
					const anime = resolved.get(item.file.id);
					if (anime) item.anime = anime;
				}
			} catch (error) {
				logger.debug(
					{ event: "playback.history_context_unavailable", err: error },
					"Anime context unavailable for playback history.",
				);
			}
		}
		logger.debug(
			{ event: "playback.history_loaded", view, count: items.length },
			"Playback history loaded.",
		);
		return {
			availability: "checked",
			items,
			...(nextCursor ? { nextCursor } : {}),
		};
	}

	return { latestResume, history };
}
