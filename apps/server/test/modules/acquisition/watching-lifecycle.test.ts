import { expect, test, vi } from "vitest";

import {
	config,
	fixture,
	required,
	setupTestLifecycle,
	workKey,
} from "./support/watching-automation-fixture.js";

setupTestLifecycle();

test("Watching only schedules list refreshes while enabled", async () => {
	const f = await fixture();
	const interval = 15 * 60_000;
	vi.useFakeTimers();
	try {
		f.watching.start();
		await vi.advanceTimersByTimeAsync(interval);
		expect(f.refresh).not.toHaveBeenCalled();
		await f.enable();
		expect(f.refresh).toHaveBeenCalledTimes(1);
		f.snapshot.fresh = false;
		await vi.advanceTimersByTimeAsync(interval - 1);
		expect(f.refresh).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(f.refresh).toHaveBeenCalledTimes(2);
		f.watching.disable(f.watching.status().revision);
		await vi.advanceTimersByTimeAsync(interval);
		expect(f.refresh).toHaveBeenCalledTimes(2);
	} finally {
		await f.watching.close();
		vi.useRealTimers();
	}
});

test("Watching group gates existing subscriptions while manual takeover and pause remain independent", async () => {
	const f = await fixture();
	await f.enable();
	await f.watching.tick();
	await f.subscriptions.resolvePending();
	const saved = required(f.db.acquisition.subscription(workKey));
	for (const status of ["watching", "rewatching"] as const) {
		required(f.snapshot.entries[0]).status = status;
		f.snapshot.revision = status;
		await f.watching.tick();
		expect(f.subscriptions.selection().subscription(workKey)?.enabled).toBe(
			true,
		);
	}
	f.snapshot.fresh = false;
	expect(f.subscriptions.selection().subscription(workKey)?.enabled).toBe(
		false,
	);
	f.snapshot.fresh = true;
	f.watching.disable(f.watching.status().revision);
	expect(f.subscriptions.selection().subscription(workKey)?.enabled).toBe(
		false,
	);
	expect(f.subscriptions.activeSourceIds()).toEqual([]);
	await expect(
		f.subscriptions.setEnabled(workKey, saved.revision, true),
	).rejects.toThrow(/Watching settings/);
	const taken = await f.subscriptions.save({
		workKey,
		revision: saved.revision,
		source: null,
		startEpisode: 2,
		profileId: "custom:instant",
		target: {
			destinationRevision: "destination",
			connectionGeneration: "downloader",
		},
	});
	expect(taken.subscription).toMatchObject({
		management: "manual",
		runState: "active",
	});
	f.snapshot.accountId = "different";
	f.snapshot.generation = "different";
	expect(f.subscriptions.selection().subscription(workKey)?.enabled).toBe(true);
	const paused = await f.subscriptions.setEnabled(
		workKey,
		required(taken.subscription).revision,
		false,
	);
	const edited = await f.subscriptions.save({
		workKey,
		revision: paused.subscription?.revision ?? null,
		source: null,
		startEpisode: 2,
		profileId: "custom:instant",
		target: {
			destinationRevision: "destination",
			connectionGeneration: "downloader",
		},
	});
	expect(edited.subscription?.enabled).toBe(false);
});

test("cancelling an automatic subscription directly records an exclusion until explicitly included again", async () => {
	const f = await fixture();
	await f.enable();
	await f.watching.tick();
	await f.subscriptions.resolvePending();
	const created = required(f.db.acquisition.subscription(workKey));
	expect(f.db.acquisition.authorization(workKey)).not.toBeNull();
	await f.subscriptions.remove(workKey, created.revision);
	expect(f.db.acquisition.subscription(workKey)).toBeNull();
	expect(f.db.acquisition.authorization(workKey)).toBeNull();
	await f.watching.tick();
	expect(f.db.acquisition.subscription(workKey)).toBeNull();
	const row = required(f.watching.status().works[0]);
	expect(row.excluded).toBe(true);
	// Exclusion persists even if the work leaves and returns to Watching.
	required(f.snapshot.entries[0]).status = "paused";
	f.snapshot.revision = "paused";
	await f.watching.tick();
	required(f.snapshot.entries[0]).status = "watching";
	required(f.snapshot.entries[0]).progress = 8;
	f.snapshot.revision = "returned";
	await f.watching.tick();
	expect(f.db.acquisition.subscription(workKey)).toBeNull();
	const excludedRow = required(
		f.watching.status().works.find((w) => w.workKey === workKey),
	);
	expect(excludedRow.excluded).toBe(true);
	f.watching.override({
		accountId: required(f.snapshot.accountId),
		trackingGeneration: f.snapshot.generation,
		workKey,
		revision: excludedRow.revision,
		excluded: false,
		paused: false,
	});
	await f.watching.tick();
	expect(f.db.acquisition.subscription(workKey)).toMatchObject({
		createdBy: "watching",
		startEpisode: 9,
	});
});

test("exclusion cancels an existing automatic subscription and inclusion creates a fresh one from current progress", async () => {
	const f = await fixture();
	await f.enable();
	await f.watching.tick();
	await f.subscriptions.resolvePending();
	expect(f.db.acquisition.authorization(workKey)).not.toBeNull();
	const row = required(f.watching.status().works[0]);
	f.watching.override({
		accountId: required(f.snapshot.accountId),
		trackingGeneration: f.snapshot.generation,
		workKey,
		revision: row.revision,
		excluded: true,
		paused: false,
	});
	expect(f.db.acquisition.subscription(workKey)).toBeNull();
	expect(f.db.acquisition.authorization(workKey)).toBeNull();
	await f.subscriptions.resolvePending();
	expect(f.search).toHaveBeenCalledTimes(1);
	const excluded = required(f.watching.status().works[0]);
	expect(excluded.excluded).toBe(true);
	required(f.snapshot.entries[0]).progress = 5;
	f.watching.override({
		accountId: required(f.snapshot.accountId),
		trackingGeneration: f.snapshot.generation,
		workKey,
		revision: excluded.revision,
		excluded: false,
		paused: false,
	});
	await f.watching.tick();
	expect(f.db.acquisition.subscription(workKey)).toMatchObject({
		createdBy: "watching",
		startEpisode: 6,
	});
	expect(f.subscriptions.selection().subscription(workKey)?.enabled).toBe(true);
});

test("full local coverage completes both ownership kinds; count growth reopens, manual pauses survive", async () => {
	const f = await fixture();
	await f.enable();
	await f.watching.tick();
	f.target.work.episodeCount = 4;
	f.target.availableEpisodes = [3];
	await f.subscriptions.resolvePending();
	expect(f.subscriptions.get(workKey).subscription?.runState).toBe("active");
	f.target.availableEpisodes = [3, 4];
	await f.subscriptions.checkCompletion();
	expect(f.subscriptions.get(workKey).subscription?.runState).toBe("completed");
	expect(f.subscriptions.selection().subscription(workKey)?.enabled).toBe(
		false,
	);
	expect(f.subscriptions.activeSourceIds()).toEqual([]);
	f.watching.disable(f.watching.status().revision);
	f.target.work.episodeCount = 5;
	await f.subscriptions.checkCompletion();
	expect(f.subscriptions.get(workKey).subscription?.runState).toBe("disabled");
	const current = required(f.db.acquisition.subscription(workKey));
	await f.subscriptions.save({
		workKey,
		revision: current.revision,
		source: null,
		startEpisode: 3,
		profileId: "custom:instant",
		target: {
			destinationRevision: "destination",
			connectionGeneration: "downloader",
		},
	});
	f.target.availableEpisodes = [3, 4, 5];
	await f.subscriptions.checkCompletion();
	const completed = required(f.subscriptions.get(workKey).subscription);
	expect(completed.runState).toBe("completed");
	await f.subscriptions.setEnabled(workKey, completed.revision, true);
	await f.subscriptions.checkCompletion();
	expect(f.subscriptions.get(workKey).subscription?.runState).toBe("active");
	const resumed = required(f.subscriptions.get(workKey).subscription);
	await f.subscriptions.setEnabled(workKey, resumed.revision, false);
	f.target.work.episodeCount = 6;
	await f.subscriptions.checkCompletion();
	expect(f.subscriptions.get(workKey).subscription?.runState).toBe("paused");
});

test("completed automatic records survive restart and explicit resume still obeys the group switch", async () => {
	const f = await fixture();
	await f.enable();
	await f.watching.tick();
	f.target.work.episodeCount = 3;
	f.target.availableEpisodes = [3];
	await f.subscriptions.checkCompletion();
	const completed = required(f.db.acquisition.subscription(workKey));
	expect(f.subscriptions.get(workKey).subscription?.runState).toBe("completed");
	await f.watching.tick();
	expect(f.db.acquisition.subscription(workKey)?.revision).toBe(
		completed.revision,
	);
	await f.watching.close();
	await f.subscriptions.close();
	await f.sources.runtime.close();
	f.db.close();
	const reopened = await f.open();
	expect(reopened.subscriptions.get(workKey).subscription?.runState).toBe(
		"completed",
	);
	reopened.watching.disable(reopened.watching.status().revision);
	await reopened.subscriptions.setEnabled(workKey, completed.revision, true);
	await reopened.subscriptions.checkCompletion();
	expect(reopened.subscriptions.get(workKey).subscription?.runState).toBe(
		"disabled",
	);
	const preview = await reopened.watching.preview(
		"resume",
		reopened.watching.status().revision,
		config,
	);
	reopened.watching.confirm("resume", preview.id);
	expect(reopened.subscriptions.get(workKey).subscription?.runState).toBe(
		"active",
	);
});

test.each([null, 0, 2, 3.5, 10001])(
	"unknown or invalid total %s never completes a subscription",
	async (total) => {
		const f = await fixture();
		await f.enable();
		await f.watching.tick();
		f.target.work.episodeCount = total;
		f.target.availableEpisodes = [1, 2, 3, 4];
		await f.subscriptions.checkCompletion();
		expect(f.subscriptions.get(workKey).subscription?.runState).toBe("active");
	},
);

test("renewal preserves manual priority and repairs managed pending scope after source and destination changes", async () => {
	const f = await fixture();
	await f.enable();
	await f.watching.tick();
	f.destination.revision = "new-destination";
	expect(f.subscriptions.get(workKey).subscription?.runState).toBe(
		"destination_changed",
	);
	const preview = await f.enable();
	expect(preview.destination).toBe("/downloads");
	await f.subscriptions.resolvePending();
	expect(f.db.acquisition.authorization(workKey)?.destinationRevision).toBe(
		"new-destination",
	);
});

test.each(["watching", "rewatching"])(
	"%s transitions and progress updates preserve the subscription; leaving cancels and returning recreates from current progress",
	async (initial) => {
		const f = await fixture();
		const entry = required(f.snapshot.entries[0]);
		entry.status = initial;
		await f.enable();
		await f.watching.tick();
		await f.subscriptions.resolvePending();
		const saved = required(f.db.acquisition.subscription(workKey));
		const authorization = f.db.acquisition.authorization(workKey);

		for (const status of ["rewatching", "watching", "rewatching"] as const) {
			entry.status = status;
			entry.progress = 8;
			f.snapshot.revision = `${initial}-${status}`;
			await f.watching.tick();
			expect(f.db.acquisition.subscription(workKey)).toEqual(saved);
			expect(f.db.acquisition.authorization(workKey)).toEqual(authorization);
			expect(f.subscriptions.get(workKey).subscription?.runState).toBe(
				"active",
			);
		}

		for (const departedStatus of [
			"paused",
			"completed",
			"dropped",
			"planned",
		] as const) {
			entry.status = departedStatus;
			f.snapshot.revision = `${initial}-${departedStatus}`;
			await f.watching.tick();
			expect(f.db.acquisition.subscription(workKey)).toBeNull();
			expect(f.db.acquisition.authorization(workKey)).toBeNull();
			expect(f.watching.status().works).toEqual([]);

			entry.status = "rewatching";
			entry.progress = 8;
			f.snapshot.revision = `${initial}-return-${departedStatus}`;
			const preview = await f.watching.preview(
				"session",
				f.watching.status().revision,
				config,
			);
			expect(preview.works[0]?.startEpisode).toBe(9);
			await f.watching.tick();
			expect(f.db.acquisition.subscription(workKey)).toMatchObject({
				createdBy: "watching",
				startEpisode: 9,
			});
		}

		// Removing the entry from the list entirely also cancels without excluding.
		f.snapshot.entries = [];
		f.snapshot.revision = `${initial}-removed`;
		await f.watching.tick();
		expect(f.db.acquisition.subscription(workKey)).toBeNull();
		expect(f.db.acquisition.authorization(workKey)).toBeNull();
		f.snapshot.entries = [
			{ workKey, title: "Frieren", status: "watching", progress: 10 },
		];
		f.snapshot.revision = `${initial}-readded`;
		await f.watching.tick();
		expect(f.db.acquisition.subscription(workKey)).toMatchObject({
			createdBy: "watching",
			startEpisode: 11,
		});
	},
);

test("existing manual subscriptions stay under manual control when entering or leaving Watching", async () => {
	const f = await fixture();
	f.snapshot.entries = [];
	await f.subscriptions.save({
		workKey,
		revision: null,
		source: { kind: "automatic" },
		startEpisode: 2,
		profileId: "custom:instant",
		target: {
			destinationRevision: "destination",
			connectionGeneration: "downloader",
		},
	});
	await f.enable();
	f.snapshot.entries = [
		{ workKey, title: "Frieren", status: "watching", progress: 8 },
	];
	f.snapshot.revision = "entered";
	await f.watching.tick();
	expect(f.db.acquisition.subscription(workKey)).toMatchObject({
		startEpisode: 2,
	});
	expect(f.db.acquisition.subscription(workKey)?.createdBy).toBeUndefined();
	f.snapshot.entries = [];
	f.snapshot.revision = "left";
	await f.watching.tick();
	expect(f.db.acquisition.subscription(workKey)).toMatchObject({
		startEpisode: 2,
	});
	expect(f.db.acquisition.subscription(workKey)?.createdBy).toBeUndefined();
});

test("unreliable tracking lists defer departure cleanup without deleting automatic subscriptions", async () => {
	const f = await fixture();
	await f.enable();
	await f.watching.tick();
	await f.subscriptions.resolvePending();
	const saved = required(f.db.acquisition.subscription(workKey));

	// Partial sync
	f.snapshot.entries = [];
	f.snapshot.complete = false;
	f.snapshot.revision = null;
	await f.watching.tick();
	expect(f.db.acquisition.subscription(workKey)).toEqual(saved);

	// Stale / failed refresh
	f.snapshot.complete = true;
	f.snapshot.fresh = false;
	f.snapshot.revision = "stale";
	f.refresh.mockRejectedValueOnce(new Error("sync failed"));
	await f.watching.tick();
	expect(f.db.acquisition.subscription(workKey)).toEqual(saved);

	// Disconnected / account mismatch
	f.snapshot.fresh = true;
	f.snapshot.accountId = "other-account";
	f.snapshot.revision = "other";
	await f.watching.tick();
	expect(f.db.acquisition.subscription(workKey)).toEqual(saved);

	// Even if the other account enables automation, it cannot cancel the first account's subscription.
	const otherPreview = await f.watching.preview(
		"other-session",
		f.watching.status().revision,
		config,
	);
	f.watching.confirm("other-session", otherPreview.id);
	await f.watching.tick();
	expect(f.db.acquisition.subscription(workKey)).toEqual(saved);
});

test("first complete sync after upgrade cancels departed and excluded automatic subscriptions before admitting new works", async () => {
	const f = await fixture();
	await f.enable();
	// Seed 62 manual subscriptions + 1 departed legacy automatic subscription (without a member row)
	// + 1 excluded automatic subscription = 64 total subscriptions (at capacity).
	for (let i = 100; i < 162; i++) {
		await f.subscriptions.save({
			workKey: `anilist:anime:${i}`,
			revision: null,
			source: { kind: "automatic" },
			startEpisode: 1,
			profileId: "custom:instant",
			target: {
				destinationRevision: "destination",
				connectionGeneration: "downloader",
			},
		});
	}
	const departedKey = "anilist:anime:200";
	f.db.acquisition.saveSubscription(
		{
			workKey: departedKey,
			feedId: null,
			sourceInput: null,
			startEpisode: 2,
			enabled: true,
			revision: "legacy-departed",
			createdBy: "watching",
			watchingAccountId: "tracking-account",
			automatic: {
				sourceGeneration: f.sources.api.connector.settings().generation,
				target: {
					destinationRevision: "destination",
					connectionGeneration: "downloader",
				},
				retryAt: 0,
			},
		},
		[],
	);
	const excludedKey = "anilist:anime:201";
	f.db.acquisition.saveSubscription(
		{
			workKey: excludedKey,
			feedId: null,
			sourceInput: null,
			startEpisode: 1,
			enabled: true,
			revision: "legacy-excluded",
			createdBy: "watching",
			watchingAccountId: "tracking-account",
		},
		[],
	);
	f.db.acquisition.watching.saveMember({
		accountId: "tracking-account",
		workKey: excludedKey,
		revision: "legacy-member",
		title: "Excluded",
		excluded: true,
		paused: false,
		subscriptionRevision: null,
		grantId: null,
		startEpisode: 1,
		reason: "excluded",
		retryAt: 0,
	});
	expect(f.subscriptions.hasCapacity()).toBe(false);

	f.snapshot.entries = [
		{ workKey, title: "Frieren", status: "watching", progress: 2 },
		{
			workKey: excludedKey,
			title: "Excluded",
			status: "watching",
			progress: 0,
		},
	];
	f.snapshot.revision = "upgrade-sync";
	await f.watching.tick();

	expect(f.db.acquisition.subscription(departedKey)).toBeNull();
	expect(f.db.acquisition.subscription(excludedKey)).toBeNull();
	expect(f.db.acquisition.subscription(workKey)).toMatchObject({
		createdBy: "watching",
		startEpisode: 3,
	});
	expect(f.subscriptions.hasCapacity()).toBe(true);
});

test("entering Rewatching leaves completed subscriptions completed without new discovery", async () => {
	const f = await fixture();
	await f.enable();
	await f.watching.tick();
	f.target.work.episodeCount = 3;
	f.target.availableEpisodes = [3];
	await f.subscriptions.checkCompletion();
	const saved = f.db.acquisition.subscription(workKey);
	required(f.snapshot.entries[0]).status = "rewatching";
	required(f.snapshot.entries[0]).progress = 0;
	f.snapshot.revision = "rewatching";
	await f.watching.tick();
	await f.subscriptions.resolvePending();
	expect(f.subscriptions.get(workKey).subscription?.runState).toBe("completed");
	expect(f.db.acquisition.subscription(workKey)).toEqual(saved);
	expect(f.search).not.toHaveBeenCalled();
});
