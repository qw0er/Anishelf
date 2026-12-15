import { abortable } from "../../../../shared/abortable.js";
import type { AcquisitionTarget } from "../../../identification/public.js";
import type { ManifestPreviewCandidate } from "../../manifest-preview.js";
import type { selectCandidates } from "../../release-selection.js";
import {
	type ReleaseEvidence,
	SourceError,
	type SourcePublication,
} from "../../sources/public.js";
import { scheduleAiring, waitingForAiring } from "../domain/airing-schedule.js";
import type { Candidate, Subscription } from "../domain/model.js";
import type { SubscriptionsContext } from "./context.js";
import {
	evaluateCoverage,
	previewCoverage,
	shortlistPacks,
	unresolvedPack,
} from "./coverage.js";

type SelectionInput = Parameters<typeof selectCandidates>[0];
type Attempt = NonNullable<Subscription["discovery"]>["attempts"][number];

export interface SubscriptionCheck {
	candidates: Candidate[];
	error: string | null;
	discovery?: NonNullable<Subscription["discovery"]>;
}

function requestedEpisodes(
	subscription: Subscription,
	target: AcquisitionTarget,
	input: SelectionInput,
	candidates: readonly Candidate[],
) {
	const { startEpisode } = subscription;
	const schedule = scheduleAiring(subscription, target, input.now, 0);
	const next = target.airing?.nextEpisode;
	let end = waitingForAiring(schedule)
		? startEpisode - 1
		: (schedule.episode ?? 0);
	// The next broadcast establishes a backlog range. With uncertain metadata,
	// use only the first missing episode and already observed episode numbers.
	if (target.airing?.status === "FINISHED" && target.work.episodeCount !== null)
		end = target.work.episodeCount;
	else if (schedule.metadataFresh && next && Number.isSafeInteger(next.episode))
		end =
			next.episode -
			Number(next.airingAt > input.now || schedule.reason === "release_delay");
	else if (!waitingForAiring(schedule))
		end = Math.max(
			end,
			...target.availableEpisodes,
			...candidates.flatMap(({ episode, reasons }) =>
				episode !== null && !reasons.includes("identity_unconfirmed")
					? [episode]
					: [],
			),
		);
	const covered = new Set([
		...target.availableEpisodes,
		...(input.activeEpisodes ?? []),
	]);
	for (const candidate of candidates) {
		if (candidate.episode === null) continue;
		if (
			candidate.status === "selected" ||
			(candidate.reasons.includes("existing_download") &&
				!candidate.reasons.includes("identity_unconfirmed")) ||
			candidate.reasons.includes("episode_downloading") ||
			(candidate.reasons.length === 1 &&
				candidate.reasons[0] === "waiting_for_level")
		)
			covered.add(candidate.episode);
	}
	const requested = new Set<number>();
	const upper = Math.min(end, target.work.episodeCount ?? 10000, 10000);
	for (let episode = startEpisode; episode <= upper; episode++) {
		if (!covered.has(episode) && !input.reservedEpisodes?.has(episode))
			requested.add(episode);
	}
	return requested;
}

export async function checkFallback(
	context: SubscriptionsContext,
	subscription: Subscription,
	primary: Pick<SourcePublication, "snapshot" | "content">,
	input: SelectionInput,
	candidates: Candidate[],
): Promise<SubscriptionCheck> {
	const { sources, logger } = context.options;
	if (!input.profile || input.downloadsUnknown)
		return {
			candidates,
			error: input.downloadsUnknown ? "assessment_unavailable" : null,
		};
	const requested = requestedEpisodes(
		subscription,
		input.target,
		input,
		candidates,
	);
	if (!requested.size) return { candidates, error: null };
	if (
		primary.snapshot.error ||
		primary.snapshot.checkedAt === null ||
		(primary.snapshot.coverage?.limited &&
			(primary.snapshot.coverage.reason !== "missing_pagination" ||
				primary.snapshot.coverage.resumable ||
				primary.snapshot.coverage.interruption)) ||
		candidates.some(unresolvedPack)
	) {
		logger.info(
			{
				event: "acquisition.subscription_fallback_deferred",
				workKey: subscription.workKey,
				sourceId: primary.snapshot.id,
				coverage: primary.snapshot.coverage?.reason,
				episodes: [...requested],
			},
			"Subscription source coverage is incomplete.",
		);
		return { candidates, error: "discovery_unavailable" };
	}

	const settings = sources.connector.settings();
	if (!settings.ready || !input.target.searchTitles.length)
		return { candidates, error: null };
	const boundProvider =
		subscription.sourceInput?.kind === "search"
			? subscription.sourceInput.providerId
			: null;
	const attempts: Attempt[] = [];
	const entries: ReleaseEvidence[] = [];
	const inspections: ManifestPreviewCandidate[][] = [];
	const owners = new Map<
		string,
		{
			source: NonNullable<NonNullable<Candidate["selection"]>["source"]>;
			attempt: Attempt;
		}
	>();
	const entryKey = (feedId: string, entryId: string) =>
		JSON.stringify([feedId, entryId]);
	for (const providerId of settings.providers) {
		if (providerId === boundProvider) continue;
		try {
			const publication = await abortable(
				sources.fetch(
					{
						kind: "search",
						connectionRevision: settings.generation,
						providerId,
						titles: input.target.searchTitles,
					},
					{ history: "continue" },
				),
				context.signal,
			);
			context.open();
			if (publication.snapshot.id === primary.snapshot.id) continue;
			publication.commit(() => {});
			const {
				id: feedId,
				entries: releases,
				coverage,
				error,
			} = publication.snapshot;
			const attempt: Attempt = {
				providerId,
				code: error,
				reasons: [],
				outcome: error
					? "unavailable"
					: releases.length
						? "no_eligible"
						: "no_match",
				limited: coverage?.limited ?? false,
			};
			attempts.push(attempt);
			for (const entry of releases) {
				const id = entryKey(feedId, entry.id);
				owners.set(id, { source: { feedId, entryId: entry.id }, attempt });
				entries.push({ ...entry, id });
			}
			inspections.push(shortlistPacks(context, publication, input.target));
		} catch (error) {
			if (!(error instanceof SourceError)) throw error;
			attempts.push({
				providerId,
				code: error.code,
				reasons: [],
				outcome: "unavailable",
				limited: false,
				...(error.retryAt ? { retryAt: error.retryAt } : {}),
			});
		}
	}
	const inspection = inspections
		.flatMap((list) => list.map((candidate, index) => ({ candidate, index })))
		.sort((a, b) => a.index - b.index)
		.map(({ candidate }) => candidate);
	const previewInput = {
		...input,
		feed: { entries },
		history:
			input.history?.filter((candidate) => !input.locked?.has(candidate.id)) ??
			[],
	};
	const previews = await previewCoverage(context, previewInput, inspection);
	const fallback = evaluateCoverage(
		context,
		previewInput,
		inspection.map(({ publication, entry }) => ({
			publication,
			entry: {
				...entry,
				id: entryKey(publication.snapshot.id, entry.id),
			},
		})),
		previews,
		requested,
	).filter(({ episode }) => episode === null || requested.has(episode));
	for (const candidate of fallback) {
		const owner = owners.get(candidate.entryId);
		if (!owner || !candidate.selection) continue;
		const { source, attempt } = owner;
		candidate.selection.source = source;
		if (attempt.code) continue;
		if (unresolvedPack(candidate)) attempt.limited = true;
		if (
			candidate.episode !== null &&
			(candidate.status === "selected" ||
				(candidate.reasons.length > 0 &&
					candidate.reasons.every((reason) =>
						[
							"waiting_for_level",
							"another_version_selected",
							"newer_revision_available",
							"duplicate_release",
						].includes(reason),
					)))
		) {
			attempt.outcome = "matched";
			attempt.episodes ??= [];
			if (!attempt.episodes.includes(candidate.episode))
				attempt.episodes.push(candidate.episode);
		}
		for (const reason of candidate.reasons)
			if (attempt.reasons.length < 20 && !attempt.reasons.includes(reason))
				attempt.reasons.push(reason);
	}

	logger.info(
		{
			event: "acquisition.subscription_fallback_checked",
			workKey: subscription.workKey,
			sourceId: primary.snapshot.id,
			episodes: [...requested],
			attempts,
			selected: fallback
				.filter(({ status }) => status === "selected")
				.map(({ episode, selection }) => ({
					episode,
					sourceId: selection?.source?.feedId,
				})),
		},
		"Checked other sources for uncovered subscription episodes.",
	);
	return {
		candidates: [...candidates, ...fallback],
		error: attempts.some(({ code, limited }) => code || limited)
			? "discovery_unavailable"
			: null,
		...(attempts.length
			? { discovery: { checkedAt: context.now(), attempts } }
			: {}),
	};
}
