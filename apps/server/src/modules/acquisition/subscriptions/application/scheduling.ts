import type { AcquisitionTarget } from "../../../identification/public.js";
import type { SourceSnapshot } from "../../sources/public.js";
import {
	airingMetadataInterval,
	airingPolicy,
	scheduleAiring,
	waitingForAiring,
} from "../domain/airing-schedule.js";
import type { Subscription } from "../domain/model.js";
import type { SubscriptionsContext } from "./context.js";
import type { EvaluatedSubscription } from "./publication.js";

/** Owns advisory search timing. It never grants or revokes permission. */
export class SubscriptionScheduling {
	private readonly pending = new Map<
		string,
		{ revision: string; task: Promise<AcquisitionTarget | null> }
	>();
	constructor(private readonly context: SubscriptionsContext) {}
	private normalDue(sub: Subscription) {
		return sub.feedId
			? (this.context.options.sources.snapshot(sub.feedId)?.nextAttemptAt ?? 0)
			: (sub.automatic?.retryAt ?? 0);
	}
	update(sub: Subscription, target: AcquisitionTarget | null) {
		const current = this.context.options.store.subscription(sub.workKey);
		if (
			this.context.signal.aborted ||
			!current ||
			(current.completion && !current.completion.resumed) ||
			current.revision !== sub.revision
		)
			return;
		const schedule = scheduleAiring(
			current,
			target,
			this.context.now(),
			this.normalDue(current),
		);
		if (
			schedule.followUpAt != null &&
			schedule.episode !== null &&
			this.context.options
				.reservedEpisodes?.(current.workKey)
				.has(schedule.episode)
		) {
			schedule.followUpAt = null;
			schedule.nextCheckAt = this.normalDue(current);
		}
		if (
			this.context.options.store.saveSchedule(
				current.workKey,
				current.revision,
				schedule,
			)
		) {
			const reasonChanged = current.schedule?.reason !== schedule.reason;
			const nextCheckChanged =
				current.schedule?.nextCheckAt !== schedule.nextCheckAt;
			if (reasonChanged || nextCheckChanged) {
				const log = reasonChanged
					? this.context.options.logger.info.bind(this.context.options.logger)
					: this.context.options.logger.debug.bind(this.context.options.logger);
				log(
					{
						event: "acquisition.subscription_scheduled",
						workKey: sub.workKey,
						...schedule,
					},
					"Subscription search timing updated; airing does not prove resource availability.",
				);
			}
		}
	}
	async ensure(sub: Subscription): Promise<void> {
		await this.read(sub);
	}
	read(sub: Subscription): Promise<AcquisitionTarget | null> {
		const pending = this.pending.get(sub.workKey);
		if (pending)
			return pending.revision === sub.revision
				? pending.task
				: pending.task.then(() => this.read(sub));
		const task = (async () => {
			let target: AcquisitionTarget | null = null;
			try {
				target = await this.context.options.anime.target(
					sub.workKey,
					this.context.signal,
					"subscription_schedule",
					sub.schedule && waitingForAiring(sub.schedule)
						? airingMetadataInterval(sub.schedule.airingAt, this.context.now())
						: undefined,
				);
			} catch {
				/* Metadata failure uses a bounded fallback, without changing subscription permission. */
			}
			this.update(sub, target);
			return target;
		})().finally(() => {
			this.pending.delete(sub.workKey);
		});
		this.pending.set(sub.workKey, { revision: sub.revision, task });
		return task;
	}
	dueAt(sub: Subscription) {
		const schedule = sub.schedule;
		if (!schedule) return 0;
		// Metadata expiry must be reconsidered even while source searches are suspended.
		if (waitingForAiring(schedule))
			return Math.min(
				schedule.nextCheckAt ?? Infinity,
				schedule.metadataCheckAt,
			);
		return Math.min(
			schedule.nextCheckAt ?? this.normalDue(sub),
			this.normalDue(sub),
		);
	}
	resourceDueAt(sub: Subscription) {
		return sub.schedule && waitingForAiring(sub.schedule)
			? (sub.schedule.nextCheckAt ?? Infinity)
			: this.dueAt(sub);
	}
	maySearch(sub: Subscription) {
		const schedule = sub.schedule;
		if (schedule && waitingForAiring(schedule))
			return (
				schedule.nextCheckAt !== null &&
				schedule.nextCheckAt <= this.context.now()
			);
		return this.dueAt(sub) <= this.context.now();
	}
	attempted(sub: Subscription, manual: boolean) {
		const current = this.context.options.store.subscription(sub.workKey);
		if (!current || current.revision !== sub.revision || !current.schedule)
			return;
		const schedule = {
			...current.schedule,
			lastAttemptAt: this.context.now(),
			wakeAt: null,
		};
		if (!waitingForAiring(schedule))
			schedule.nextCheckAt = this.context.now() + airingPolicy.retryMs;
		this.context.options.store.saveSchedule(
			current.workKey,
			current.revision,
			schedule,
		);
		const log = manual
			? this.context.options.logger.info.bind(this.context.options.logger)
			: this.context.options.logger.debug.bind(this.context.options.logger);
		log(
			{
				event: "acquisition.subscription_search_requested",
				workKey: sub.workKey,
				manual,
				reason: schedule.reason,
				episode: schedule.episode,
			},
			"Subscription search requested under existing authorization.",
		);
	}
	releasePriority(sub: Subscription): number {
		const airingAt = sub.schedule?.airingAt;
		const now = this.context.now();
		return airingAt != null &&
			now >= airingAt + airingPolicy.releaseDelayMs &&
			now < airingAt + 2 * airingPolicy.followUpDelayMs
			? 1
			: 0;
	}
	followUpDue(sub: Subscription): boolean {
		return (
			sub.schedule?.followUpAt != null &&
			sub.schedule.followUpAt <= this.context.now()
		);
	}
	collected(
		result: EvaluatedSubscription,
		source: SourceSnapshot,
		manual: boolean,
	) {
		const {
			subscription,
			candidates,
			error,
			activeEpisodes,
			downloadStateKnown,
		} = result;
		const current = this.context.options.store.subscription(
			subscription.workKey,
		);
		const schedule = current?.schedule;
		if (
			!current ||
			!schedule ||
			current.revision !== subscription.revision ||
			waitingForAiring(schedule)
		)
			return;
		const now = this.context.now();
		const followUpDeadline =
			schedule.airingAt == null
				? null
				: schedule.airingAt + airingPolicy.followUpDelayMs;
		const complete =
			downloadStateKnown === true &&
			!source.error &&
			!source.coverage?.limited &&
			!source.coverage?.interruption &&
			!error;
		const covered =
			(schedule.episode !== null &&
				(activeEpisodes?.has(schedule.episode) ||
					this.context.options
						.reservedEpisodes?.(current.workKey)
						.has(schedule.episode))) ||
			candidates.some(
				(candidate) =>
					candidate.episode === schedule.episode &&
					(candidate.status === "selected" ||
						candidate.reasons.includes("episode_downloading") ||
						candidate.reasons.includes("existing_download")),
			);
		const scheduleFollowUp =
			!manual &&
			complete &&
			!covered &&
			schedule.episode !== null &&
			schedule.airingAt !== null &&
			followUpDeadline !== null &&
			now >= schedule.airingAt + airingPolicy.releaseDelayMs &&
			now < followUpDeadline;
		const followUpAt = scheduleFollowUp
			? followUpDeadline
			: manual &&
					!covered &&
					schedule.followUpAt != null &&
					now < schedule.followUpAt
				? schedule.followUpAt
				: null;
		if (followUpAt !== null && schedule.followUpAt !== followUpAt)
			this.context.options.logger.info(
				{
					event: "acquisition.subscription_release_follow_up_scheduled",
					workKey: current.workKey,
					episode: schedule.episode,
					followUpAt,
				},
				"Scheduled one follow-up check for the newly aired episode.",
			);
		this.context.options.store.saveSchedule(current.workKey, current.revision, {
			...schedule,
			followUpAt,
			nextCheckAt: followUpAt ?? this.normalDue(current),
		});
	}
	async close() {
		await Promise.allSettled(
			[...this.pending.values()].map((pending) => pending.task),
		);
	}
}
