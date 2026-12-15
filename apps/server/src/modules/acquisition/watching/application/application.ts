import { createHash, randomUUID } from "node:crypto";
import { workReference } from "@anishelf/contracts/references";
import type { Logger } from "pino";
import { abortable } from "../../../../shared/abortable.js";
import { DomainError } from "../../../../shared/errors.js";
import { isActiveViewing } from "../../../tracking/public.js";
import type { SourcesApi } from "../../sources/public.js";
import type {
	SaveSubscriptionInput,
	Subscription,
	SubscriptionsApi,
} from "../../subscriptions/public.js";
import type {
	WatchingGrant,
	WatchingMember,
	WatchingPolicy,
	WatchingStore,
} from "../domain/model.js";
import type {
	WatchingApi,
	WatchingConfig,
	WatchingListPort,
	WatchingPreview,
	WatchingSnapshot,
	WatchingStatus,
} from "../public.js";

import { projectWatchingPreviewWork } from "./preview.js";

import { WatchingReconciliation, watchingConflict } from "./reconcile.js";

interface Options {
	store: WatchingStore;
	hasCapacity?(): boolean;
	renewManaged?(
		accountId: string,
		target: { destinationRevision: string; connectionGeneration: string },
		workKeys: readonly string[],
	): void;
	transaction(operation: () => void): void;
	tracking?: WatchingListPort;
	sources: SourcesApi;
	subscriptions: SubscriptionsApi;
	subscription(key: string): Subscription | null;
	allSubscriptions(): Subscription[];
	removeManaged(workKey: string, revision: string): boolean;
	admit(
		input: SaveSubscriptionInput,
		commit: (subscription: Subscription) => void,
	): void;
	target(): {
		revision: string;
		connectionGeneration: string;
		validated: boolean;
		path: string;
	} | null;
	logger: Logger;
	now?: () => number;
}
const emptySnapshot: WatchingSnapshot = {
	accountId: null,
	generation: "unavailable",
	revision: null,
	complete: false,
	fresh: false,
	refreshAllowed: false,
	retryAt: null,
	entries: [],
};
export class WatchingApplication implements WatchingApi {
	private timer: ReturnType<typeof setTimeout> | undefined;
	private started = false;
	private running: Promise<void> | undefined;
	private readonly shutdown = new AbortController();
	private readonly previews = new Map<
		string,
		{
			sessionId: string;
			grant: WatchingGrant;
			snapshot: string;
			scope: string;
			result: WatchingPreview;
		}
	>();
	private readonly reconciliation: WatchingReconciliation;

	constructor(private readonly options: Options) {
		this.reconciliation = new WatchingReconciliation({
			store: options.store,
			transaction: (operation) => options.transaction(operation),
			signal: this.shutdown.signal,
			logger: options.logger,
			...(options.tracking ? { tracking: options.tracking } : {}),
			policy: () => this.policy(),
			snapshot: () => this.snapshot(),
			reason: (policy, snapshot) => this.reason(policy, snapshot),
			hasReliableList: (policy, snapshot) =>
				this.hasReliableList(policy, snapshot),
			now: () => this.now(),
			subscription: (key) => options.subscription(key),
			allSubscriptions: () => options.allSubscriptions(),
			removeManaged: (workKey, revision) =>
				options.removeManaged(workKey, revision),
			managedReason: (subscription) => this.managedReason(subscription),
			put: (row) => this.put(row),
			member: (accountId, key) => this.member(accountId, key) ?? undefined,
			make: (accountId, key, title) => this.make(accountId, key, title),
			hasCapacity: () => options.hasCapacity?.() ?? true,
			admit: (input, commit) => options.admit(input, commit),
		});
	}

	private subscriptionReason(key: string): string | null {
		return this.options.subscription(key) ? "subscription_present" : null;
	}
	private now() {
		return this.options.now?.() ?? Date.now();
	}
	private policy(): WatchingPolicy {
		return (
			this.options.store.policy() ?? {
				revision: "unconfigured",
				enabled: false,
				grant: null,
				appliedSnapshot: null,
			}
		);
	}
	private snapshot() {
		return this.options.tracking?.snapshot() ?? emptySnapshot;
	}
	private member(accountId: string, key: string) {
		return this.options.store.member(accountId, key);
	}
	private put(row: WatchingMember) {
		const viewingStatus =
			this.snapshot().entries.find((entry) => entry.workKey === row.workKey)
				?.status ?? null;
		const previousReason = this.member(row.accountId, row.workKey)?.reason;
		if (previousReason !== row.reason) {
			const transientTrackingFlap =
				row.reason === "tracking_unavailable" ||
				previousReason === "tracking_unavailable";
			const log = transientTrackingFlap
				? this.options.logger.debug.bind(this.options.logger)
				: this.options.logger.info.bind(this.options.logger);
			log(
				{
					event: "acquisition.watching_decision",
					viewingStatus,
					activeViewing: isActiveViewing(viewingStatus),
					workKey: row.workKey,
					accountId: row.accountId,
					reason: row.reason,
				},
				"Watching eligibility changed.",
			);
		}
		this.options.store.saveMember({ ...row, revision: randomUUID() });
	}
	private make(accountId: string, key: string, title: string): WatchingMember {
		return {
			accountId,
			workKey: key,
			title,
			revision: randomUUID(),
			excluded: false,
			paused: false,
			subscriptionRevision: null,
			grantId: null,
			startEpisode: null,
			reason: "pending",
			retryAt: 0,
		};
	}
	private hasReliableList(
		policy = this.policy(),
		snapshot = this.snapshot(),
	): boolean {
		return Boolean(
			policy.enabled &&
				policy.grant &&
				snapshot.accountId === policy.grant.accountId &&
				snapshot.generation === policy.grant.trackingGeneration &&
				snapshot.complete &&
				snapshot.fresh &&
				snapshot.revision,
		);
	}
	private reason(
		policy = this.policy(),
		snapshot = this.snapshot(),
		requireProfile = true,
	): string {
		if (!policy.enabled || !policy.grant) return "disabled";
		const grant = policy.grant;
		if (
			snapshot.accountId !== grant.accountId ||
			snapshot.generation !== grant.trackingGeneration
		)
			return "tracking_account_changed";
		if (
			snapshot.entries.filter((entry) => isActiveViewing(entry.status)).length >
			500
		)
			return "work_limit";
		if (!snapshot.complete || !snapshot.fresh || !snapshot.revision)
			return "tracking_unavailable";
		if (
			this.options.sources.connector.settings().generation !==
			grant.sourceRevision
		)
			return "source_changed";
		if (requireProfile && !this.effectiveProfile().available)
			return "profile_unavailable";
		const target = this.options.target();
		if (
			!target?.validated ||
			target.revision !== grant.destinationRevision ||
			target.connectionGeneration !== grant.downloaderGeneration
		)
			return "destination_changed";
		return "ready";
	}
	stopReason(subscription: Subscription): string | null {
		if (subscription.createdBy !== "watching") return null;
		const policy = this.policy();
		const reason = this.reason(policy, this.snapshot(), false);
		if (reason !== "ready") return reason;
		if (
			!subscription.watchingAccountId ||
			subscription.watchingAccountId !== policy.grant?.accountId
		)
			return "authorization_required";
		if (
			subscription.sourceInput?.kind === "search" &&
			subscription.sourceInput.connectionRevision !==
				this.options.sources.connector.settings().generation
		)
			return "source_reselection_required";
		const row = this.member(
			subscription.watchingAccountId,
			subscription.workKey,
		);
		if (row?.excluded || row?.paused) return "excluded";
		if (
			!this.snapshot().entries.some(
				(entry) =>
					entry.workKey === subscription.workKey &&
					isActiveViewing(entry.status),
			)
		)
			return "not_watching";
		return null;
	}
	manualRemove(key: string, removed?: Subscription) {
		const snapshot = this.snapshot();
		const policy = this.policy();
		const accounts =
			removed?.createdBy === "watching" && removed.watchingAccountId
				? new Set([removed.watchingAccountId])
				: new Set(
						this.options.store
							.members()
							.filter((row) => row.workKey === key)
							.map((row) => row.accountId),
					);
		if (
			!(removed?.createdBy === "watching" && removed.watchingAccountId) &&
			(snapshot.accountId ?? policy.grant?.accountId)
		) {
			const accountId = snapshot.accountId ?? policy.grant?.accountId;
			if (accountId) accounts.add(accountId);
		}
		const isConfirmedDeparted = (accountId: string) =>
			snapshot.accountId === accountId &&
			snapshot.complete &&
			snapshot.fresh &&
			snapshot.revision !== null &&
			(!policy.grant ||
				policy.grant.accountId !== accountId ||
				snapshot.generation === policy.grant.trackingGeneration) &&
			!snapshot.entries.some(
				(entry) => entry.workKey === key && isActiveViewing(entry.status),
			);
		for (const accountId of accounts) {
			const existing = this.member(accountId, key);
			if (removed?.createdBy === "watching" && isConfirmedDeparted(accountId)) {
				if (existing && !existing.excluded) {
					this.options.store.deleteMember(accountId, key);
				} else if (existing?.excluded) {
					this.put({
						...existing,
						excluded: true,
						paused: false,
						subscriptionRevision: null,
						grantId: null,
						startEpisode: null,
						reason: "excluded",
						retryAt: 0,
					});
				}
				continue;
			}
			const row =
				existing ??
				this.make(
					accountId,
					key,
					snapshot.entries.find((entry) => entry.workKey === key)?.title ?? key,
				);
			this.put({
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
	}
	private assertProfileAvailable() {
		if (!this.effectiveProfile().available)
			throw new DomainError(
				"ACQUISITION_UNAVAILABLE",
				"The global default acquisition profile is unavailable. Select an available profile in Settings.",
			);
	}
	private effectiveProfile() {
		const catalog = this.options.subscriptions.profiles();
		return {
			id: catalog.selectedProfileId,
			name:
				catalog.profiles.find((p) => p.id === catalog.selectedProfileId)
					?.name ?? catalog.selectedProfileId,
			available: catalog.selectionAvailable,
		};
	}
	status(): WatchingStatus {
		const snapshot = this.snapshot(),
			policy = this.policy();
		const rows = this.options.store
			.members()
			.filter((row) => row.accountId === snapshot.accountId);
		const keys = [
			...new Set([
				...snapshot.entries
					.filter((entry) => isActiveViewing(entry.status))
					.map((entry) => entry.workKey),
				...rows.map((row) => row.workKey),
			]),
		].sort();
		return {
			effectiveProfile: this.effectiveProfile(),
			revision: policy.revision,
			enabled: policy.enabled,
			reason: this.reason(policy, snapshot),
			accountId: snapshot.accountId,
			trackingGeneration: snapshot.generation,
			config: policy.grant ? { backlog: policy.grant.backlog } : null,
			works: keys.map((workKey) => {
				const row = rows.find((row) => row.workKey === workKey);
				const subscription = this.options.subscription(workKey);
				const entry = snapshot.entries.find(
					(entry) => entry.workKey === workKey,
				);
				return {
					workKey,
					title: entry?.title ?? row?.title ?? workKey,
					revision: row?.revision ?? null,
					managed: subscription?.createdBy === "watching",
					excluded: row?.excluded ?? false,
					paused:
						subscription?.createdBy === "watching" &&
						Boolean(this.stopReason(subscription)),
					startEpisode: subscription?.startEpisode ?? row?.startEpisode ?? null,
					reason:
						(subscription?.createdBy === "watching"
							? this.managedReason(subscription)
							: this.subscriptionReason(workKey)) ??
						(row?.excluded ? "excluded" : (row?.reason ?? "pending")),
				};
			}),
		};
	}
	private managedReason(subscription: Subscription) {
		if (subscription.completion && !subscription.completion.resumed)
			return "completed";
		return this.stopReason(subscription) ?? "managed";
	}
	private scope(snapshot: WatchingSnapshot) {
		return createHash("sha256")
			.update(
				JSON.stringify(
					snapshot.entries
						.filter((entry) => isActiveViewing(entry.status))
						.map((entry) => [
							entry.workKey,
							this.options.subscription(entry.workKey)?.revision,
							this.member(snapshot.accountId ?? "", entry.workKey)?.revision,
						]),
				),
			)
			.digest("hex");
	}

	async preview(
		sessionId: string,
		revision: string,
		config: WatchingConfig,
	): Promise<WatchingPreview> {
		if (this.shutdown.signal.aborted || revision !== this.policy().revision)
			watchingConflict();
		const snapshot = this.options.tracking
			? await abortable(this.options.tracking.refresh(), this.shutdown.signal)
			: undefined;
		if (
			!snapshot?.accountId ||
			!snapshot.complete ||
			!snapshot.fresh ||
			!snapshot.revision
		)
			throw new DomainError(
				"ACQUISITION_UNAVAILABLE",
				"A fresh complete tracking list is required.",
			);
		this.assertProfileAvailable();
		const target = this.options.target(),
			sources = this.options.sources.connector.settings();
		if (!target?.validated || !sources.ready)
			throw new DomainError(
				"ACQUISITION_UNAVAILABLE",
				"Validate a download destination and configure a release profile and source sites first.",
			);
		if (revision !== this.policy().revision) watchingConflict();
		const entries = snapshot.entries.filter((entry) =>
			isActiveViewing(entry.status),
		);
		if (entries.length > 500)
			throw new DomainError(
				"ACQUISITION_UNAVAILABLE",
				"Automation currently supports at most 500 Watching works.",
			);
		const result: WatchingPreview = {
			effectiveProfile: this.effectiveProfile(),
			id: randomUUID(),
			expiresAt: this.now() + 300000,
			revision,
			config,
			destination: target.path,
			providers: [...sources.providers],
			works: entries.map((entry) =>
				projectWatchingPreviewWork({
					entry,
					backlog: config.backlog,
					member: this.member(snapshot.accountId ?? "", entry.workKey),
					existingStartEpisode:
						this.options.subscription(entry.workKey)?.startEpisode ?? null,
					existingReason: this.subscriptionReason(entry.workKey),
					hasSearchSource:
						this.options.subscription(entry.workKey)?.sourceInput?.kind ===
						"search",
				}),
			),
		};
		// One candidate per session, bounded globally; activation candidates never persist.
		for (const [id, value] of this.previews)
			if (value.sessionId === sessionId || value.result.expiresAt <= this.now())
				this.previews.delete(id);
		if (this.previews.size >= 20)
			this.previews.delete(this.previews.keys().next().value ?? "");
		this.previews.set(result.id, {
			sessionId,
			snapshot: snapshot.revision,
			scope: this.scope(snapshot),
			result,
			grant: {
				id: randomUUID(),
				...config,
				accountId: snapshot.accountId,
				trackingGeneration: snapshot.generation,
				sourceRevision: sources.generation,
				destinationRevision: target.revision,
				downloaderGeneration: target.connectionGeneration,
			},
		});
		this.options.logger.info(
			{
				event: "acquisition.watching_previewed",
				works: entries.length,
				rewatchingWorks: entries.filter(
					(entry) => entry.status === "rewatching",
				).length,
				profileId: this.effectiveProfile().id,
				backlog: config.backlog,
			},
			"Watching activation scope prepared without authorizing downloads.",
		);
		return structuredClone(result);
	}
	confirm(sessionId: string, id: string): WatchingStatus {
		const candidate = this.previews.get(id);
		if (
			!candidate ||
			candidate.sessionId !== sessionId ||
			candidate.result.expiresAt <= this.now() ||
			candidate.result.revision !== this.policy().revision
		)
			watchingConflict();
		this.assertProfileAvailable();
		const policy: WatchingPolicy = {
			revision: randomUUID(),
			enabled: true,
			grant: candidate.grant,
			appliedSnapshot: null,
		};
		if (
			this.shutdown.signal.aborted ||
			this.reason(policy) !== "ready" ||
			this.snapshot().revision !== candidate.snapshot ||
			this.scope(this.snapshot()) !== candidate.scope
		)
			watchingConflict();
		this.options.transaction(() => {
			if (this.policy().revision !== candidate.result.revision)
				watchingConflict();
			this.options.store.savePolicy(policy);
			for (const work of candidate.result.works) {
				const subscription = this.options.subscription(work.workKey);
				if (
					subscription?.createdBy === "watching" &&
					!subscription.enabled &&
					(!subscription.watchingAccountId ||
						subscription.watchingAccountId === candidate.grant.accountId)
				) {
					this.options.removeManaged(
						subscription.workKey,
						subscription.revision,
					);
					const row =
						this.member(candidate.grant.accountId, work.workKey) ??
						this.make(candidate.grant.accountId, work.workKey, work.title);
					this.put({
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
			}
			this.options.renewManaged?.(
				candidate.grant.accountId,
				{
					destinationRevision: candidate.grant.destinationRevision,
					connectionGeneration: candidate.grant.downloaderGeneration,
				},
				candidate.result.works.map((work) => work.workKey),
			);
		});
		this.previews.delete(id);
		if (this.started) void this.tick();
		this.options.logger.info(
			{ event: "acquisition.watching_enabled", grantId: policy.grant?.id },
			"Watching automation explicitly enabled.",
		);
		return this.status();
	}
	disable(revision: string): WatchingStatus {
		if (revision !== this.policy().revision) watchingConflict();
		this.options.store.savePolicy({
			...this.policy(),
			enabled: false,
			revision: randomUUID(),
		});
		this.previews.clear();
		this.schedule();
		this.options.logger.info(
			{ event: "acquisition.watching_disabled" },
			"New managed acquisitions stopped; existing transfers continue.",
		);
		return this.status();
	}
	override(input: Parameters<WatchingApi["override"]>[0]): WatchingStatus {
		try {
			workReference(input.workKey);
		} catch {
			throw new DomainError("INVALID_REQUEST", "Invalid anime reference.");
		}
		const snapshot = this.snapshot();
		if (
			snapshot.accountId !== input.accountId ||
			snapshot.generation !== input.trackingGeneration
		)
			watchingConflict();
		const row = this.member(input.accountId, input.workKey),
			entry = snapshot.entries.find((entry) => entry.workKey === input.workKey);
		if ((row?.revision ?? null) !== input.revision) watchingConflict();
		if (!entry && !row)
			throw new DomainError(
				"INVALID_REQUEST",
				"Work is not in the tracking snapshot.",
			);
		let cancelled = false;
		this.options.transaction(() => {
			const currentSnapshot = this.snapshot();
			if (
				currentSnapshot.accountId !== input.accountId ||
				currentSnapshot.generation !== input.trackingGeneration
			)
				watchingConflict();
			const currentRow = this.member(input.accountId, input.workKey);
			const currentEntry = currentSnapshot.entries.find(
				(e) => e.workKey === input.workKey,
			);
			if ((currentRow?.revision ?? null) !== input.revision) watchingConflict();
			if (!currentEntry && !currentRow)
				throw new DomainError(
					"INVALID_REQUEST",
					"Work is not in the tracking snapshot.",
				);
			if (input.excluded) {
				const existing = this.options.subscription(input.workKey);
				if (
					existing?.createdBy === "watching" &&
					(!existing.watchingAccountId ||
						existing.watchingAccountId === input.accountId)
				) {
					cancelled = this.options.removeManaged(
						existing.workKey,
						existing.revision,
					);
				}
				this.put({
					...(currentRow ??
						this.make(
							input.accountId,
							input.workKey,
							currentEntry?.title ?? input.workKey,
						)),
					excluded: true,
					paused: false,
					subscriptionRevision: null,
					grantId: null,
					startEpisode: null,
					reason: "excluded",
					retryAt: 0,
				});
			} else if (
				currentSnapshot.complete &&
				currentSnapshot.fresh &&
				!isActiveViewing(currentEntry?.status) &&
				!this.options.subscription(input.workKey)
			) {
				if (currentRow) {
					this.options.store.deleteMember(input.accountId, input.workKey);
				}
			} else {
				this.put({
					...(currentRow ??
						this.make(
							input.accountId,
							input.workKey,
							currentEntry?.title ?? input.workKey,
						)),
					excluded: false,
					paused: false,
					subscriptionRevision: null,
					grantId: null,
					startEpisode: null,
					reason: "pending",
					retryAt: 0,
				});
			}
		});
		if (cancelled) {
			this.options.logger.info(
				{
					event: "acquisition.watching_subscription_cancelled",
					workKey: input.workKey,
					accountId: input.accountId,
					viewingStatus: entry?.status ?? null,
					reason: "excluded",
				},
				"Watching cancelled an automatic subscription and released its slot.",
			);
		}
		this.options.logger.info(
			{
				event: "acquisition.watching_override_saved",
				workKey: input.workKey,
				excluded: input.excluded,
				paused: false,
			},
			"Manual Watching override saved.",
		);
		return this.status();
	}

	tick(): Promise<void> {
		if (this.running || this.shutdown.signal.aborted)
			return this.running ?? Promise.resolve();
		const task = this.reconciliation.reconcile().catch(() => {
			if (!this.shutdown.signal.aborted)
				this.options.logger.warn(
					{ event: "acquisition.watching_reconciliation_failed" },
					"Watching reconciliation will retry without changing accepted scopes.",
				);
		});
		this.running = task;
		void task.finally(() => {
			this.running = undefined;
			this.schedule();
		});
		return task;
	}
	start() {
		if (this.started || this.shutdown.signal.aborted) return;
		this.started = true;
		void this.tick();
	}
	private schedule() {
		clearTimeout(this.timer);
		if (!this.started || this.shutdown.signal.aborted || !this.policy().enabled)
			return;
		const snapshot = this.snapshot();
		const now = this.now();
		const retryAt = Math.max(now + 15 * 60_000, snapshot.retryAt ?? 0);
		const due = snapshot.fresh ? (snapshot.refreshAt ?? retryAt) : retryAt;
		const delay = Math.max(1000, Math.min(due - now, 2_147_483_647));
		this.timer = setTimeout(() => void this.tick(), delay);
		this.timer.unref();
	}
	stop() {
		this.shutdown.abort();
		clearTimeout(this.timer);
		this.previews.clear();
	}
	async close() {
		this.stop();
		await this.running;
	}
}
