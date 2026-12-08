import { and, eq } from "drizzle-orm";
import type { Store } from "../../../../platform/database/store.js";
import type {
	Candidate,
	Subscription,
	SubscriptionAuthorization,
} from "../domain/model.js";
import type { SubscriptionStore } from "../ports.js";
import { acquisitionCandidatesCache } from "./cache-schema.js";
import {
	readAcquisitionAuthorizations,
	readAcquisitionSubscriptions,
	writeAcquisitionAuthorizations,
	writeAcquisitionSubscriptions,
} from "./records.js";
import {
	acquisitionAuthorizations as authorizations,
	acquisitionSubscriptions as subscriptions,
} from "./schema.js";

export class SubscriptionRepository implements SubscriptionStore {
	private readonly discoveryCache: Map<string, Subscription["discovery"]>;
	private readonly candidatesCache: Map<string, Candidate[]>;
	constructor(
		private readonly store: Store,
		private readonly cacheStore: Store = store,
		discoveryCache?: Map<string, Subscription["discovery"]>,
		candidatesCache?: Map<string, Candidate[]>,
	) {
		this.discoveryCache =
			discoveryCache ?? new Map<string, Subscription["discovery"]>();
		this.candidatesCache = candidatesCache ?? new Map<string, Candidate[]>();
	}
	transaction(operation: () => void) {
		const prevDiscovery = new Map(this.discoveryCache);
		const prevCandidates = new Map(this.candidatesCache);
		const run = () =>
			this.cacheStore === this.store
				? operation()
				: this.cacheStore.transaction(() => operation(), {
						behavior: "immediate",
					});
		try {
			this.store.transaction(run, { behavior: "immediate" });
		} catch (error) {
			this.discoveryCache.clear();
			for (const [k, v] of prevDiscovery) this.discoveryCache.set(k, v);
			this.candidatesCache.clear();
			for (const [k, v] of prevCandidates) this.candidatesCache.set(k, v);
			throw error;
		}
	}
	authorization(workKey: string) {
		const row = this.store
			.select()
			.from(authorizations)
			.where(eq(authorizations.workKey, workKey))
			.get();
		return row ? readAcquisitionAuthorizations(this.store, row) : null;
	}
	authorize(value: SubscriptionAuthorization) {
		writeAcquisitionAuthorizations(this.store, value);
	}
	revoke(workKey: string) {
		this.store
			.delete(authorizations)
			.where(eq(authorizations.workKey, workKey))
			.run();
	}
	subscription(workKey: string) {
		const row = this.store
			.select()
			.from(subscriptions)
			.where(eq(subscriptions.workKey, workKey))
			.get();
		return row
			? readAcquisitionSubscriptions(
					this.store,
					row,
					this.discoveryCache.get(workKey),
				)
			: null;
	}
	subscriptions() {
		return this.store
			.select()
			.from(subscriptions)
			.all()
			.map((row) =>
				readAcquisitionSubscriptions(
					this.store,
					row,
					this.discoveryCache.get(row.workKey),
				),
			);
	}

	candidates(workKey: string): Candidate[] {
		const cached = this.candidatesCache.get(workKey);
		if (cached) return cached;
		const row = this.cacheStore
			.select({ candidates: acquisitionCandidatesCache.candidates })
			.from(acquisitionCandidatesCache)
			.where(eq(acquisitionCandidatesCache.workKey, workKey))
			.get();
		const list = row?.candidates ?? [];
		this.candidatesCache.set(workKey, list);
		return list;
	}

	saveSchedule(
		workKey: string,
		revision: string,
		schedule: NonNullable<Subscription["schedule"]>,
	) {
		return (
			this.store
				.update(subscriptions)
				.set({ schedule })
				.where(
					and(
						eq(subscriptions.workKey, workKey),
						eq(subscriptions.revision, revision),
					),
				)
				.run().changes === 1
		);
	}
	saveSubscription(subscription: Subscription, result: Candidate[]) {
		this.store.transaction((store) => {
			writeAcquisitionSubscriptions(store, subscription);
		});
		if (subscription.discovery)
			this.discoveryCache.set(subscription.workKey, subscription.discovery);
		else this.discoveryCache.delete(subscription.workKey);
		this.replaceCandidates(subscription.workKey, result);
	}
	private replaceCandidates(workKey: string, result: Candidate[]) {
		this.candidatesCache.set(workKey, result);
		this.cacheStore
			.insert(acquisitionCandidatesCache)
			.values({ workKey, candidates: result })
			.onConflictDoUpdate({
				target: acquisitionCandidatesCache.workKey,
				set: { candidates: result },
			})
			.run();
	}
	updateCandidates(
		subscription: Subscription,
		result: Candidate[],
		error: string | null = null,
		discovery?: NonNullable<Subscription["discovery"]>,
	) {
		const updated = this.store.transaction((store) => {
			const row = store
				.select()
				.from(subscriptions)
				.where(eq(subscriptions.workKey, subscription.workKey))
				.get();
			if (!row) return false;
			const current = readAcquisitionSubscriptions(store, row);
			if (!current.enabled || current.revision !== subscription.revision)
				return false;
			writeAcquisitionSubscriptions(store, {
				...current,
				lastError: error,
			});
			return true;
		});
		if (!updated) return false;
		if (discovery) this.discoveryCache.set(subscription.workKey, discovery);
		this.replaceCandidates(subscription.workKey, result);
		return true;
	}
	remove(workKey: string, revision: string) {
		const removed = this.store.transaction((store) => {
			const row = store
				.select()
				.from(subscriptions)
				.where(eq(subscriptions.workKey, workKey))
				.get();
			if (!row || row.revision !== revision) return false;
			store
				.delete(subscriptions)
				.where(eq(subscriptions.workKey, workKey))
				.run();
			store
				.delete(authorizations)
				.where(eq(authorizations.workKey, workKey))
				.run();
			return true;
		});
		if (!removed) return false;
		this.discoveryCache.delete(workKey);
		this.candidatesCache.delete(workKey);
		this.cacheStore
			.delete(acquisitionCandidatesCache)
			.where(eq(acquisitionCandidatesCache.workKey, workKey))
			.run();
		return true;
	}
}
