import { randomUUID } from "node:crypto";
import type { SourcePublication } from "../../sources/public.js";
import type { Subscription } from "../domain/model.js";
import {
	acquisitionProfileFingerprint,
	builtinAcquisitionProfiles,
	defaultAcquisitionProfileId,
} from "../domain/profiles.js";
import type { SubscriptionsContext } from "./context.js";
import type {
	DiscoveryCollection,
	SubscriptionDiscovery,
} from "./discovery.js";

/** A persisted subscription may wait for a site; no download permission exists until binding succeeds. */
export class PendingSubscriptions {
	private running: Promise<void> | undefined;
	constructor(
		private readonly context: SubscriptionsContext,
		private readonly discovery: SubscriptionDiscovery,
		private readonly onBound: (publication: SourcePublication) => Promise<void>,
	) {}
	tick(): Promise<void> {
		if (this.running) return this.running;
		const task = this.run().finally(() => {
			this.running = undefined;
		});
		this.running = task;
		return task;
	}
	private async run() {
		let attempted = 0;
		for (const sub of this.context.options.store.subscriptions()) {
			if (!this.context.runnable(sub) || sub.feedId || !sub.automatic) continue;
			if (this.context.scheduling.dueAt(sub) > this.context.now()) continue;
			await this.context.scheduling.ensure(sub);
			const current = optionsSubscription(this.context, sub);
			if (!this.context.scheduling.maySearch(current)) continue;
			if (attempted++ >= 5) break;
			await this.resolve(current, false, true);
		}
	}
	async resolve(sub: Subscription, force = false, assessed = false) {
		if (!assessed) await this.context.scheduling.ensure(sub);
		sub = optionsSubscription(this.context, sub);
		if (!force && !this.context.scheduling.maySearch(sub)) return;
		const { options } = this.context,
			scope = sub.automatic;
		if (!scope || sub.feedId || !this.context.runnable(sub)) return;
		const policyRevision = this.context.profileScope(sub);
		const current = () =>
			!this.context.signal.aborted &&
			options.store.subscription(sub.workKey)?.revision === sub.revision &&
			this.context.runnable(sub) &&
			this.context.profileScope(sub) === policyRevision;
		const permitted = () => {
			const profile = (options.profiles ?? builtinAcquisitionProfiles).find(
				(profile) =>
					profile.id ===
					(sub.profileId ??
						options.defaultProfileId?.() ??
						defaultAcquisitionProfileId),
			);
			const target = options.downloadTarget?.();
			return (
				options.sources.connector.settings().generation ===
					scope.sourceGeneration &&
				profile &&
				(sub.createdBy === "watching" ||
					acquisitionProfileFingerprint(profile) ===
						scope.profileFingerprint) &&
				(!scope.target ||
					(target?.validated &&
						target.revision === scope.target.destinationRevision &&
						target.connectionGeneration === scope.target.connectionGeneration))
			);
		};
		let discovery = sub.discovery;
		let collected: readonly DiscoveryCollection[] = [];
		const checkpoint = () => {
			for (const { publication } of collected) publication.commit(() => {});
		};
		const retain = (reason: string, retryAt = 0) => {
			if (!current()) return;
			options.store.saveSubscription(
				{
					...optionsSubscription(this.context, sub),
					lastError: reason,
					...(discovery ? { discovery } : {}),
					automatic: {
						...scope,
						retryAt: Math.max(this.context.now() + 5 * 60_000, retryAt),
					},
				},
				[],
			);
			options.logger.info(
				{
					event: "acquisition.subscription_discovery_deferred",
					workKey: sub.workKey,
					reason,
				},
				"Subscription retained for background discovery.",
			);
		};
		if (!current()) return;
		if (!permitted()) {
			retain("authorization_required");
			return;
		}
		this.context.scheduling.attempted(sub, force);
		sub = optionsSubscription(this.context, sub);
		discovery = { checkedAt: this.context.now(), attempts: [] };
		try {
			const result = await this.discovery.search(
				{
					workKey: sub.workKey,
					revision: sub.revision,
					startEpisode: sub.startEpisode,
					profileId: sub.profileId ?? null,
				},
				{
					permitted: current,
					refresh: force,
					collected: (publications) => {
						collected = publications;
					},
				},
			);
			if (!current()) return;
			if (!permitted()) {
				retain("authorization_required");
				return;
			}
			discovery = { checkedAt: this.context.now(), attempts: result.attempts };
			if (!result.source) {
				const limited =
					result.attempts.length > 0 &&
					result.attempts.every((attempt) => attempt.code === "rate_limited");
				if (limited) {
					retain(
						"rate_limited",
						Math.min(
							...result.attempts.map(
								(attempt) => attempt.retryAt ?? this.context.now() + 300000,
							),
						),
					);
					return;
				}
				options.store.transaction(() => {
					checkpoint();
					const incomplete = result.attempts.some(
						(attempt) => attempt.outcome === "unavailable" || attempt.limited,
					);
					const nextSourceCheck = Math.min(
						...collected.map(
							({ publication }) => publication.snapshot.nextAttemptAt,
						),
						this.context.now() + 30 * 60_000,
					);
					retain(
						incomplete ? "discovery_unavailable" : "no_eligible_source",
						nextSourceCheck,
					);
				});
				return;
			}
			const source = result.source;
			const selected = collected.find(
				(entry) => entry.source === source,
			)?.publication;
			let bound = false;
			options.store.transaction(() => {
				if (!current() || !permitted()) return;
				checkpoint();
				const feed = options.sources.snapshot(source);
				if (!feed) return;
				const resolved = {
					...optionsSubscription(this.context, sub),
					sourceInput: result.source,
					feedId: feed.id,
					lastError: null,
					...(discovery ? { discovery } : {}),
					revision: randomUUID(),
					automatic: null,
				};
				options.store.saveSubscription(resolved, []);
				if (scope.target)
					options.store.authorize({
						workKey: sub.workKey,
						feedId: feed.id,
						startEpisode: sub.startEpisode,
						...scope.target,
					});
				bound = true;
				options.logger.info(
					{
						event: "acquisition.subscription_source_bound",
						workKey: sub.workKey,
						sourceId: feed.id,
						revision: resolved.revision,
					},
					"Background discovery bound the subscription and its accepted download scope.",
				);
			});
			if (bound && selected) await this.onBound(selected);
		} catch {
			retain("discovery_unavailable");
		}
	}
}

function optionsSubscription(
	context: SubscriptionsContext,
	previous: Subscription,
): Subscription {
	const current = context.options.store.subscription(previous.workKey);
	return current?.revision === previous.revision ? current : previous;
}
