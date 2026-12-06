import type { AcquisitionTarget } from "../../../anime/public.js";
import {
	activeDownloads,
	type selectCandidates,
} from "../../release-selection.js";
import type { SourcePublication } from "../../sources/public.js";
import type { Subscription } from "../domain/model.js";
import {
	builtinAcquisitionProfiles,
	defaultAcquisitionProfileId,
} from "../domain/profiles.js";
import type { SubscriptionsContext, SubscriptionsOptions } from "./context.js";
import { inspectCoverage, shortlistPacks } from "./coverage.js";
import { checkFallback } from "./fallback.js";

export async function evaluateCandidates(
	context: SubscriptionsContext,
	subscription: Subscription,
	publication: Pick<SourcePublication, "snapshot" | "content">,
	target: AcquisitionTarget,
	checkOtherSources = false,
) {
	const { options } = context;
	const feed = publication.snapshot;
	let tasks: Awaited<ReturnType<SubscriptionsOptions["downloads"]>> = null,
		downloadsUnknown = false;
	try {
		tasks = await options.downloads(context.signal);
	} catch {
		downloadsUnknown = true;
	}
	const current = options.store.subscription(subscription.workKey);
	const history =
		current?.feedId === subscription.feedId
			? options.store.candidates(subscription.workKey)
			: [];
	const savedProfileId =
		subscription.createdBy === "watching" ? undefined : subscription.profileId;
	const profileId =
		savedProfileId ??
		options.defaultProfileId?.() ??
		defaultAcquisitionProfileId;
	const previous = new Map(
		history.map((candidate) => [candidate.id, candidate]),
	);
	const assessReleaseTitle = options.anime.assessReleaseTitle.bind(
		options.anime,
	);
	const active = activeDownloads(tasks ?? [], target, assessReleaseTitle);
	const input: Parameters<typeof selectCandidates>[0] = {
		recordLevelIndex: true,
		history,
		reservedEpisodes: options.reservedEpisodes?.(subscription.workKey),
		now: context.now(),
		locked: new Set(options.lockedCandidates?.(subscription.workKey) ?? []),
		profile:
			(options.profiles ?? builtinAcquisitionProfiles).find(
				(profile) => profile.id === profileId,
			) ?? null,
		subscription,
		feed,
		target,
		downloadsUnknown,
		active: active.hashes,
		activeEpisodes: active.episodes,
		assessReleaseTitle,
	};
	const primary = await inspectCoverage(
		context,
		input,
		shortlistPacks(context, publication, target),
	);
	const result =
		checkOtherSources && tasks !== null
			? await checkFallback(context, subscription, publication, input, primary)
			: { candidates: primary, error: null };

	for (const candidate of result.candidates) {
		if (
			candidate.selection &&
			!options.lockedCandidates?.(subscription.workKey).includes(candidate.id)
		)
			candidate.selection.policyRevision = context.profileScope(subscription);
		const prior = previous.get(candidate.id);
		if (JSON.stringify(prior) !== JSON.stringify(candidate))
			options.logger.info(
				{
					event: "acquisition.release_decided",
					workKey: subscription.workKey,
					candidateId: candidate.id,
					episode: candidate.episode,
					status: candidate.status,
					reasons: candidate.reasons,
					profileId: candidate.selection?.profileId,
					level: candidate.selection?.level,
					eligibleAt: candidate.selection?.eligibleAt,
					videoIndex: candidate.selection?.file?.videoIndex,
					fileEpisodes: candidate.selection?.file?.episodes,
				},
				"Release selection evaluated.",
			);
	}
	return result;
}
