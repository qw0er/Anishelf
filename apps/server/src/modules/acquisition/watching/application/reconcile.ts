import type { Logger } from "pino";
import { abortable } from "../../../../shared/abortable.js";
import { DomainError } from "../../../../shared/errors.js";
import { isActiveViewing } from "../../../tracking/public.js";
import type {
	SaveSubscriptionInput,
	Subscription,
} from "../../subscriptions/public.js";
import type {
	WatchingMember,
	WatchingPolicy,
	WatchingStore,
} from "../domain/model.js";
import type { WatchingListPort, WatchingSnapshot } from "../public.js";
import { watchingStartEpisode } from "./preview.js";

export function watchingConflict(): never {
	throw new DomainError(
		"ACQUISITION_CONFLICT",
		"Automation inputs changed. Preview and confirm again.",
	);
}

export class WatchingReconciliation {
	constructor(
		private readonly options: {
			store: Pick<WatchingStore, "members" | "savePolicy" | "deleteMember">;
			transaction(operation: () => void): void;
			tracking?: WatchingListPort;
			signal: AbortSignal;
			logger: Logger;
			policy(): WatchingPolicy;
			snapshot(): WatchingSnapshot;
			reason(policy: WatchingPolicy, snapshot?: WatchingSnapshot): string;
			hasReliableList(
				policy: WatchingPolicy,
				snapshot?: WatchingSnapshot,
			): boolean;
			now(): number;
			subscription(key: string): Subscription | null;
			allSubscriptions(): Subscription[];
			removeManaged(workKey: string, revision: string): boolean;
			managedReason(subscription: Subscription): string;
			put(row: WatchingMember): void;
			member(accountId: string, key: string): WatchingMember | undefined;
			make(accountId: string, key: string, title: string): WatchingMember;
			hasCapacity?(): boolean;
			admit(
				input: SaveSubscriptionInput,
				commit: (subscription: Subscription) => void,
			): void;
		},
	) {}
	async reconcile(): Promise<void> {
		const policy = this.options.policy();
		if (!policy.enabled || !policy.grant || !this.options.tracking) return;
		let snapshot = this.options.snapshot();
		if (
			snapshot.accountId !== policy.grant.accountId ||
			snapshot.generation !== policy.grant.trackingGeneration
		)
			return;
		if (
			!snapshot.fresh &&
			snapshot.refreshAllowed &&
			(snapshot.retryAt === null || snapshot.retryAt <= this.options.now())
		)
			snapshot = await abortable(
				this.options.tracking.refresh(),
				this.options.signal,
			);
		if (!this.options.hasReliableList(policy, snapshot)) return;
		const grant = policy.grant;
		const activeEntries = snapshot.entries.filter((entry) =>
			isActiveViewing(entry.status),
		);
		const activeWorkKeys = new Set(activeEntries.map((entry) => entry.workKey));

		// Phase 1: Cancel departed and pre-upgrade excluded automatic subscriptions
		// before admitting new works so released slots are immediately available.
		for (const sub of this.options.allSubscriptions()) {
			if (
				sub.createdBy !== "watching" ||
				sub.watchingAccountId !== grant.accountId
			)
				continue;
			const departed = !activeWorkKeys.has(sub.workKey);
			const member = this.options.member(grant.accountId, sub.workKey);
			const excluded = Boolean(member?.excluded || member?.paused);
			if (!departed && !excluded) continue;
			let cancelled = false;
			let cancelReason: "departed" | "excluded" = departed
				? "departed"
				: "excluded";
			this.options.transaction(() => {
				this.cleanupGuard(policy, snapshot);
				const current = this.options.subscription(sub.workKey);
				if (
					current?.createdBy !== "watching" ||
					current.watchingAccountId !== grant.accountId ||
					current.revision !== sub.revision
				)
					return;
				const currentMember = this.options.member(grant.accountId, sub.workKey);
				const stillExcluded = Boolean(
					currentMember?.excluded || currentMember?.paused,
				);
				if (!departed && !stillExcluded) return;
				if (!this.options.removeManaged(sub.workKey, sub.revision)) return;
				cancelled = true;
				cancelReason = departed ? "departed" : "excluded";
				if (stillExcluded) {
					this.options.put({
						...(currentMember ??
							this.options.make(grant.accountId, sub.workKey, sub.workKey)),
						excluded: true,
						paused: false,
						subscriptionRevision: null,
						grantId: null,
						startEpisode: null,
						reason: "excluded",
						retryAt: 0,
					});
				} else if (currentMember) {
					this.options.store.deleteMember(grant.accountId, sub.workKey);
				}
			});
			if (cancelled) {
				this.options.logger.info(
					{
						event: "acquisition.watching_subscription_cancelled",
						workKey: sub.workKey,
						accountId: grant.accountId,
						viewingStatus:
							snapshot.entries.find((e) => e.workKey === sub.workKey)?.status ??
							null,
						reason: cancelReason,
					},
					"Watching cancelled an automatic subscription and released its slot.",
				);
			}
		}

		for (const row of this.options.store.members()) {
			if (row.accountId !== grant.accountId) continue;
			if (!activeWorkKeys.has(row.workKey)) {
				this.cleanupGuard(policy, snapshot);
				if (row.excluded) {
					if (
						row.startEpisode !== null ||
						row.paused ||
						row.reason !== "excluded"
					) {
						this.options.put({
							...row,
							excluded: true,
							paused: false,
							subscriptionRevision: null,
							grantId: null,
							startEpisode: null,
							reason: "excluded",
							retryAt: 0,
						});
					}
				} else {
					this.options.store.deleteMember(row.accountId, row.workKey);
				}
				continue;
			}
			const subscription = this.options.subscription(row.workKey);
			if (
				subscription?.createdBy !== "watching" ||
				subscription.watchingAccountId !== grant.accountId
			)
				continue;
			const reason = this.options.managedReason(subscription);
			if (row.reason !== reason)
				this.options.put({
					...row,
					reason,
					startEpisode: subscription.startEpisode,
				});
		}

		// Phase 2: Admit newly active works under the shared subscription limit.
		if (this.options.reason(policy, snapshot) !== "ready") return;
		let attempted = 0,
			deferred = false;
		for (const entry of activeEntries) {
			this.guard(policy, snapshot);
			const existing = this.options.subscription(entry.workKey);
			const row =
				this.options.member(grant.accountId, entry.workKey) ??
				this.options.make(grant.accountId, entry.workKey, entry.title);
			if (existing) {
				if (
					existing.createdBy === "watching" &&
					existing.watchingAccountId === grant.accountId
				) {
					const reason = this.options.managedReason(existing);
					if (row.reason !== reason)
						this.options.put({
							...row,
							reason,
							startEpisode: existing.startEpisode,
						});
				}
				continue;
			}
			if (row.excluded) continue;
			if (this.options.hasCapacity?.() === false) {
				if (row.reason !== "subscription_limit")
					this.options.put({ ...row, reason: "subscription_limit" });
				continue;
			}
			const startEpisode = watchingStartEpisode(entry.progress, grant.backlog);
			if (startEpisode === null) {
				if (row.reason !== "invalid_progress")
					this.options.put({ ...row, reason: "invalid_progress" });
				continue;
			}
			if (attempted++ >= 5) {
				deferred = true;
				continue;
			}
			try {
				this.options.admit(
					{
						workKey: entry.workKey,
						revision: null,
						source: { kind: "automatic" },
						startEpisode,
						profileId: null,
						target: {
							destinationRevision: grant.destinationRevision,
							connectionGeneration: grant.downloaderGeneration,
						},
					},
					(saved) => {
						this.guard(policy, snapshot);
						const current = this.options.member(grant.accountId, entry.workKey);
						if (current && current.revision !== row.revision)
							watchingConflict();
						saved.createdBy = "watching";
						saved.profileId = null;
						if (saved.automatic) delete saved.automatic.profileFingerprint;
						saved.watchingAccountId = grant.accountId;
						this.options.put({
							...row,
							startEpisode,
							subscriptionRevision: null,
							grantId: null,
							reason: "created",
							retryAt: 0,
						});
					},
				);
				this.options.logger.info(
					{
						event: "acquisition.watching_subscription_created",
						viewingStatus: entry.status,
						activeViewing: isActiveViewing(entry.status),
						workKey: entry.workKey,
						grantId: grant.id,
					},
					"Watching created a group-managed subscription; discovery will run in the background.",
				);
			} catch (error) {
				this.options.logger.warn(
					{
						event: "acquisition.watching_creation_failed",
						workKey: entry.workKey,
						code: error instanceof DomainError ? error.code : "unavailable",
					},
					"Watching subscription creation deferred.",
				);
			}
		}
		this.guard(policy, snapshot);
		if (!deferred)
			this.options.store.savePolicy({
				...policy,
				appliedSnapshot: snapshot.revision,
			});
	}
	private cleanupGuard(policy: WatchingPolicy, snapshot: WatchingSnapshot) {
		if (
			this.options.signal.aborted ||
			this.options.policy().revision !== policy.revision ||
			!this.options.hasReliableList(policy, this.options.snapshot()) ||
			this.options.snapshot().revision !== snapshot.revision
		)
			watchingConflict();
	}
	private guard(policy: WatchingPolicy, snapshot: WatchingSnapshot) {
		if (
			this.options.signal.aborted ||
			this.options.policy().revision !== policy.revision ||
			this.options.reason(policy) !== "ready" ||
			this.options.snapshot().revision !== snapshot.revision
		)
			watchingConflict();
	}
}
