import type { AcquisitionTarget } from "../../../anime/public.js";
import {
	SourceError,
	type SourcePublication,
	type SourceSnapshot,
} from "../../sources/public.js";
import { needsHistory, waitingForAiring } from "../domain/airing-schedule.js";
import type { Candidate, Subscription } from "../domain/model.js";
import type { SubscriptionsContext } from "./context.js";
export class SubscriptionWorker {
	private readonly manualSources = new Set<string>();
	private readonly polling = new Map<string, Promise<void>>();
	constructor(
		private readonly context: SubscriptionsContext,
		private readonly evaluateCandidates: (
			subscription: Subscription,
			publication: SourcePublication,
			target: AcquisitionTarget,
			fallback: boolean,
		) => Promise<{
			candidates: Candidate[];
			error: string | null;
			discovery?: NonNullable<Subscription["discovery"]>;
		}>,
	) {}
	pollSource(
		feed: SourceSnapshot,
		options: { manual?: boolean; initial?: SourcePublication } = {},
	): Promise<void> {
		const { manual = false, initial } = options;
		if (manual) this.manualSources.add(feed.id);
		const current = this.polling.get(feed.id);
		if (current) return current;
		const task = this.runSource(feed, { manual, initial });
		this.polling.set(feed.id, task);
		void task
			.finally(() => {
				this.polling.delete(feed.id);
				this.manualSources.delete(feed.id);
			})
			.catch(() => {});
		return task;
	}
	private async runSource(
		feed: SourceSnapshot,
		{
			manual,
			initial,
		}: { manual: boolean; initial: SourcePublication | undefined },
	) {
		try {
			const owners = this.context.options.store
				.subscriptions()
				.filter(
					(item) => this.context.runnable(item) && item.feedId === feed.id,
				);
			const targets = await Promise.all(
				owners.map(
					async (sub) =>
						[sub.workKey, await this.context.scheduling.read(sub)] as const,
				),
			);
			const byWork = new Map(targets);
			this.context.open();
			const currentOwners = owners.flatMap((owner) => {
				const sub = this.context.options.store.subscription(owner.workKey);
				return sub &&
					sub.revision === owner.revision &&
					this.context.runnable(sub) &&
					sub.feedId === feed.id
					? [sub]
					: [];
			});
			manual ||= this.manualSources.has(feed.id);
			const due = currentOwners.find(
				(sub) => initial || manual || this.context.scheduling.maySearch(sub),
			);
			// A new owner of a shared source can assess its saved evidence immediately.
			const owner =
				due ??
				currentOwners.find(
					(sub) =>
						feed.checkedAt !== null &&
						sub.schedule?.lastAttemptAt == null &&
						(!sub.schedule || !waitingForAiring(sub.schedule)),
				);
			if (!owner) return;
			for (const sub of currentOwners)
				this.context.scheduling.attempted(sub, manual);
			const scan = currentOwners.some((sub) =>
				needsHistory(sub, byWork.get(sub.workKey) ?? null, this.context.now()),
			);
			const publication =
				initial ??
				(await this.context.options.sources.fetch(
					owner.sourceInput ?? feed.id,
					due
						? {
								refresh: feed.checkedAt !== null,
								history: scan ? "continue" : "hold",
							}
						: {},
				));
			const updated = publication.snapshot;
			this.context.open();
			const subscriptions = this.context.options.store
				.subscriptions()
				.filter(
					(subscription) =>
						this.context.runnable(subscription) &&
						subscription.feedId === feed.id,
				);
			if (!subscriptions.length) return;
			const results: {
				subscription: Subscription;
				candidates: Candidate[];
				error: string | null;
				discovery?: NonNullable<Subscription["discovery"]>;
				locked: string[];
				policyRevision: string;
			}[] = [];
			for (const subscription of subscriptions) {
				const policyRevision = this.context.profileScope(subscription);
				const locked =
					this.context.options.lockedCandidates?.(subscription.workKey) ?? [];
				try {
					const target = await this.context.options.anime.target(
						subscription.workKey,
						this.context.signal,
					);
					const evaluation = await this.evaluateCandidates(
						subscription,
						publication,
						target,
						!initial,
					);
					results.push({
						subscription,
						...evaluation,
						locked,
						policyRevision,
					});
				} catch {
					if (this.context.signal.aborted) return;
					results.push({
						subscription,
						candidates: this.context.options.store.candidates(
							subscription.workKey,
						),
						error: "assessment_unavailable",
						locked,
						policyRevision,
					});
					this.context.options.logger.warn(
						{
							event: "acquisition.assessment_failed",
							workKey: subscription.workKey,
							sourceId: feed.id,
						},
						"Subscription assessment will retry.",
					);
				}
			}
			this.context.open();
			publication.commit(() => {
				// A stopped automatic owner must not prevent a shared manual source from publishing.
				const active = results.filter((result) => {
					const current = this.context.options.store.subscription(
						result.subscription.workKey,
					);
					return current && this.context.runnable(current);
				});
				if (!active.length) throw new SourceError("source_conflict");
				// No await between final checks and all writes. Newly reserved choices invalidate this evaluation.
				for (const result of active) {
					const current = this.context.options.store.subscription(
						result.subscription.workKey,
					);
					const locked =
						this.context.options.lockedCandidates?.(
							result.subscription.workKey,
						) ?? [];
					if (
						current &&
						this.context.profileScope(current) !== result.policyRevision
					) {
						this.context.options.logger.info(
							{
								event: "acquisition.selection_invalidated",
								workKey: current.workKey,
								reason: "profile_changed",
							},
							"Discarding choices prepared under an earlier profile policy.",
						);
						throw new SourceError("source_conflict");
					}
					if (
						!current ||
						!this.context.runnable(current) ||
						current.revision !== result.subscription.revision ||
						JSON.stringify(locked) !== JSON.stringify(result.locked)
					)
						throw new SourceError("source_conflict");
				}
				for (const result of active) {
					if (
						!this.context.options.store.updateCandidates(
							result.subscription,
							result.candidates,
							result.error,
							result.discovery,
						)
					)
						throw new SourceError("source_conflict");
				}
			});
			for (const subscription of subscriptions)
				this.context.scheduling.collected(subscription);
			this.context.options.logger.info(
				{
					event: "acquisition.subscription_refreshed",
					feedId: feed.id,
					attemptId: publication.attemptId,
					trigger: manual ? "manual" : "scheduled",
					entries: updated.entries.length,
					targets: results.map(({ subscription, candidates, error }) => ({
						workKey: subscription.workKey,
						episode: byWork.get(subscription.workKey)
							? this.context.options.store.subscription(subscription.workKey)
									?.schedule?.episode
							: undefined,
						selected: candidates
							.filter((candidate) => candidate.status === "selected")
							.map(({ id, episode }) => ({ id, episode })),
						error,
						nextCheckAt: this.context.options.store.subscription(
							subscription.workKey,
						)?.schedule?.nextCheckAt,
					})),
				},
				"Subscription source and candidates published.",
			);
		} catch (error) {
			if (
				this.context.signal.aborted ||
				(error instanceof SourceError && error.code === "source_conflict")
			)
				return;
			const isSourceFailure = error instanceof SourceError;
			const log = isSourceFailure
				? this.context.options.logger.debug.bind(this.context.options.logger)
				: this.context.options.logger.warn.bind(this.context.options.logger);
			log(
				{
					event: "acquisition.subscription_refresh_failed",
					sourceId: feed.id,
					code: isSourceFailure ? error.code : "assessment_unavailable",
				},
				"Subscription refresh will retry; source failures are owned by Sources.",
			);
		}
	}
	async close() {
		await Promise.allSettled(this.polling.values());
	}
}
