import type { AcquisitionTarget } from "../../../identification/public.js";
import type { Subscription } from "./model.js";

export const airingPolicy = {
	releaseDelayMs: 15 * 60_000,
	followUpDelayMs: 30 * 60_000,
	metadataNearIntervalMs: 6 * 60 * 60_000,
	metadataFarIntervalMs: 24 * 60 * 60_000,
	retryMs: 5 * 60_000,
} as const;
export interface AiringSchedule {
	reason:
		| "waiting_for_premiere"
		| "waiting_for_episode"
		| "release_delay"
		| "backlog"
		| "fallback"
		| "due";
	episode: number | null;
	airingAt: number | null;
	nextCheckAt: number | null;
	metadataCheckAt: number;
	metadataFetchedAt: number | null;
	metadataFresh: boolean;
	assessedAt: number;
	lastAttemptAt: number | null;
	wakeAt: number | null;
	followUpAt?: number | null;
}
export function waitingForAiring(schedule: AiringSchedule) {
	return [
		"waiting_for_premiere",
		"waiting_for_episode",
		"release_delay",
	].includes(schedule.reason);
}
export function needsHistory(
	sub: Pick<Subscription, "startEpisode" | "schedule">,
	target: AcquisitionTarget | null,
	now: number,
) {
	if (!target) return false;
	const schedule = scheduleAiring(sub, target, now, 0);
	const total = target.work.episodeCount;
	return (
		schedule.episode !== null &&
		(total === null || schedule.episode <= total) &&
		!waitingForAiring(schedule)
	);
}
export function airingMetadataInterval(airingAt: number | null, now: number) {
	return airingAt !== null &&
		airingAt >= now &&
		airingAt - now <= airingPolicy.metadataFarIntervalMs
		? airingPolicy.metadataNearIntervalMs
		: airingPolicy.metadataFarIntervalMs;
}

/** Airing is a search hint, never release eligibility or download authorization. All times are epoch milliseconds. */
export function scheduleAiring(
	sub: Pick<Subscription, "startEpisode" | "schedule">,
	target: AcquisitionTarget | null,
	now: number,
	normalDue: number,
): AiringSchedule {
	const previous = sub.schedule;
	const info = target?.airing;
	const next = info?.nextEpisode;
	const metadataInterval = airingMetadataInterval(next?.airingAt ?? null, now);
	let episode = sub.startEpisode;
	const available = new Set(target?.availableEpisodes ?? []);
	while (episode <= 10000 && available.has(episode)) episode++;
	const result: AiringSchedule = {
		reason: "fallback",
		episode: episode <= 10000 ? episode : null,
		airingAt: null,
		nextCheckAt: normalDue,
		metadataCheckAt: now + metadataInterval,
		metadataFetchedAt: info?.fetchedAt ?? null,
		metadataFresh: false,
		assessedAt: now,
		lastAttemptAt: previous?.lastAttemptAt ?? null,
		wakeAt: previous?.wakeAt ?? null,
	};
	const validFetchedAt =
		info &&
		Number.isSafeInteger(info.fetchedAt) &&
		info.fetchedAt >= 0 &&
		info.fetchedAt <= now;
	const fresh = Boolean(
		validFetchedAt &&
			!info?.stale &&
			!info?.refreshError &&
			now - info.fetchedAt < metadataInterval,
	);
	result.metadataFresh = fresh;
	if (validFetchedAt) {
		result.metadataCheckAt = Math.max(
			now + (info.refreshing && !info.refreshError ? 30_000 : 15 * 60_000),
			info.fetchedAt + metadataInterval,
		);
		if (next && next.airingAt - now > airingPolicy.metadataFarIntervalMs)
			result.metadataCheckAt = Math.min(
				result.metadataCheckAt,
				next.airingAt - airingPolicy.metadataFarIntervalMs,
			);
	}
	const validNext =
		next &&
		Number.isSafeInteger(next.episode) &&
		next.episode >= 1 &&
		next.episode <= 10000 &&
		Number.isSafeInteger(next.airingAt) &&
		next.airingAt > 0 &&
		(target?.work.episodeCount == null ||
			next.episode <= target.work.episodeCount);
	const consistent =
		info?.status === "RELEASING" ||
		(info?.status === "NOT_YET_RELEASED" &&
			(!next || (validNext && next.episode === 1 && next.airingAt > now)));
	if (fresh && consistent && (!next || validNext)) {
		if (validNext && next) {
			if (
				(next.episode < episode && next.airingAt > now) ||
				(next.episode === episode && next.airingAt > now)
			) {
				result.reason =
					info?.status === "NOT_YET_RELEASED"
						? "waiting_for_premiere"
						: "waiting_for_episode";
				// Never extrapolate the airing time for a later accepted starting episode.
				result.airingAt = next.episode === episode ? next.airingAt : null;
				result.nextCheckAt =
					result.airingAt == null
						? null
						: result.airingAt + airingPolicy.releaseDelayMs;
			} else if (
				next.episode === episode &&
				now < next.airingAt + airingPolicy.releaseDelayMs
			) {
				result.reason = "release_delay";
				result.airingAt = next.airingAt;
				result.nextCheckAt = next.airingAt + airingPolicy.releaseDelayMs;
			} else {
				if (next.episode === episode) result.airingAt = next.airingAt;
				result.reason =
					next.episode > episode
						? "backlog"
						: next.episode === episode
							? "due"
							: "fallback";
			}
		}
	} else if (fresh && info?.status === "FINISHED" && !next)
		result.reason = "backlog";
	// A provider can roll to the next episode or fail during the release window.
	const knownAiring = previous?.episode === episode ? previous.airingAt : null;
	if (
		knownAiring != null &&
		(!fresh || (validNext && next.episode > episode)) &&
		now < knownAiring + airingPolicy.followUpDelayMs
	) {
		result.airingAt = knownAiring;
		if (now < knownAiring + airingPolicy.releaseDelayMs) {
			result.reason =
				now < knownAiring ? "waiting_for_episode" : "release_delay";
			result.nextCheckAt = knownAiring + airingPolicy.releaseDelayMs;
		}
	}
	if (
		previous?.episode === episode &&
		result.airingAt === null &&
		knownAiring != null
	)
		result.airingAt = knownAiring;

	if (
		previous?.episode === episode &&
		previous.followUpAt != null &&
		result.airingAt === knownAiring
	) {
		result.followUpAt = previous.followUpAt;
		result.nextCheckAt = Math.min(normalDue, result.followUpAt);
	}

	if (!waitingForAiring(result)) {
		if (previous && waitingForAiring(previous))
			result.wakeAt = Math.min(now, previous.nextCheckAt ?? now);
		if (
			result.wakeAt != null &&
			(result.lastAttemptAt == null || result.lastAttemptAt < result.wakeAt)
		)
			result.nextCheckAt = Math.min(normalDue, result.wakeAt);
	} else result.wakeAt = null;
	return result;
}
