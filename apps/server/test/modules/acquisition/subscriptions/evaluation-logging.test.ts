import pino from "pino";
import { expect, test } from "vitest";
import type { SubscriptionsContext } from "../../../../src/modules/acquisition/subscriptions/application/context.js";
import {
	decisionKey,
	evaluateCandidates,
} from "../../../../src/modules/acquisition/subscriptions/application/evaluation.js";
import type {
	Candidate,
	Subscription,
} from "../../../../src/modules/acquisition/subscriptions/domain/model.js";
import type { AcquisitionTarget } from "../../../../src/modules/anime/public.js";

function captureLogger() {
	const records: Array<Record<string, unknown>> = [];
	const logger = pino(
		{ level: "trace" },
		{
			write: (line: string) => {
				records.push(JSON.parse(line) as Record<string, unknown>);
			},
		},
	);
	return { logger, records };
}

test("decisionKey ignores object key order and fluctuating seeder/snapshot fields", () => {
	const fromDb: Candidate = {
		chosen: false,
		id: "cand-1",
		selection: {
			profileId: "builtin:efficient",
			fingerprint: "fp-1",
			level: "HEVC / AV1",
			firstSeenAt: 1000,
			eligibleAt: 2000,
			seeders: 5,
		},
		workKey: "anilist:anime:1",
		entryId: "entry-1",
		title: "[Group] Show - 01 [1080p][HEVC].mkv",
		episode: 1,
		status: "skipped",
		reasons: ["already_available"],
		version: "v1",
		snapshotId: "snap-1",
		publishedAt: 500,
	};
	const fresh: Candidate = {
		selection: {
			seeders: 42,
			eligibleAt: 2000,
			firstSeenAt: 1000,
			level: "HEVC / AV1",
			fingerprint: "fp-2",
			profileId: "builtin:efficient",
		},
		chosen: false,
		id: "cand-1",
		entryId: "entry-1",
		workKey: "anilist:anime:1",
		title: "[Group] Show - 01 [1080p][HEVC].mkv",
		episode: 1,
		status: "skipped",
		reasons: ["already_available"],
		version: "v1",
		snapshotId: "snap-2",
		publishedAt: 500,
	};
	expect(decisionKey(fromDb)).toBe(decisionKey(fresh));
});

test("evaluateCandidates suppresses unchanged skipped candidates and uses profileLevel without colliding with pino level", async () => {
	const { logger, records } = captureLogger();
	const subscription: Subscription = {
		workKey: "anilist:anime:1",
		revision: "rev-1",
		enabled: true,
		startEpisode: 1,
		feedId: "feed-1",
		profileId: "builtin:efficient",
	};
	const target: AcquisitionTarget = {
		work: {
			reference: { id: "anilist:anime:1" },
			snapshotId: "snap-1",
			titles: ["Show"],
			year: 2026,
			format: "TV",
			episodeCount: 12,
			season: null,
			part: null,
		},
		searchTitles: ["Show"],
		availableEpisodes: [1],
		revision: "target-rev-1",
	};
	const entry = {
		id: "entry-1",
		title: "[Group] Show - 01 [1080p][HEVC].mkv",
		publishedAt: 500,
		seeders: 10,
		link: "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567",
		download: {
			kind: "magnet",
			magnet: "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567",
		},
	};
	let storedCandidates: Candidate[] = [];
	const context = {
		signal: new AbortController().signal,
		now: () => 1_000_000,
		profileScope: () => "scope-1",
		options: {
			logger,
			profiles: [
				{
					id: "builtin:efficient",
					name: "Efficient",
					description: "test",
					levels: [
						{
							name: "HEVC / AV1",
							match: { resolutions: [1080], videoCodecs: ["hevc"] },
							acceptAfterMinutes: 0,
						},
					],
				},
			],
			downloads: async () => [],
			anime: {
				assessReleaseTitle: () => ({
					eligible: true,
					episode: 1,
					version: "v1",
					reasons: [],
					attributes: {
						subtitleLanguages: [],
						subtitleFormats: [],
						resolutions: [1080],
						videoCodecs: ["hevc"],
						sources: [],
						releaseGroups: ["Group"],
						revision: 1,
					},
				}),
			},
			store: {
				subscription: () => subscription,
				candidates: () => storedCandidates,
			},
		},
	} as unknown as SubscriptionsContext;

	const publication = {
		snapshot: {
			id: "feed-1",
			revision: "feed-rev-1",
			checkedAt: 1_000_000,
			nextAttemptAt: 1_100_000,
			error: null,
			entries: [entry],
		},
		content: { entries: [entry] },
	} as unknown as Parameters<typeof evaluateCandidates>[2];

	const first = await evaluateCandidates(
		context,
		subscription,
		publication,
		target,
	);
	expect(first.candidates).toHaveLength(1);
	const firstDecided = records.filter(
		(r) => r.event === "acquisition.release_decided",
	);
	expect(firstDecided).toHaveLength(1);
	expect(firstDecided[0]).toMatchObject({
		level: 20, // debug for skipped
		status: "skipped",
		profileLevel: "HEVC / AV1",
	});

	// Simulate DB roundtrip with different key order and changed seeders
	storedCandidates = first.candidates.map((c) => ({
		...(c.chosen !== undefined ? { chosen: c.chosen } : {}),
		id: c.id,
		...(c.selection ? { selection: { ...c.selection, seeders: 99 } } : {}),
		workKey: c.workKey,
		entryId: c.entryId,
		title: c.title,
		episode: c.episode,
		status: c.status,
		reasons: [...c.reasons],
		version: c.version,
		snapshotId: "snap-other",
		publishedAt: c.publishedAt,
	}));

	records.length = 0;
	await evaluateCandidates(context, subscription, publication, target);
	expect(
		records.filter((r) => r.event === "acquisition.release_decided"),
	).toHaveLength(0);

	// Now make episode 1 unavailable -> selected at info (30)
	target.availableEpisodes = [];
	records.length = 0;
	await evaluateCandidates(context, subscription, publication, target);
	const selectedDecided = records.filter(
		(r) => r.event === "acquisition.release_decided",
	);
	expect(selectedDecided).toHaveLength(1);
	expect(selectedDecided[0]).toMatchObject({
		level: 30, // info for selected
		status: "selected",
		profileLevel: "HEVC / AV1",
	});
});
