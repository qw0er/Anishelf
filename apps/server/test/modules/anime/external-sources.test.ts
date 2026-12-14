import pino from "pino";
import { expect, test } from "vitest";
import { createAniListSource } from "../../../src/integrations/anilist/create.js";
import { createBangumiSource } from "../../../src/integrations/bangumi/create.js";
import {
	indexCapabilities,
	indexExternalSources,
} from "../../../src/modules/anime/external-works/sources.js";

test("metadata defaults, tracking and bridge eligibility follow independent registrations", async () => {
	const logger = pino({ enabled: false });
	const first = createBangumiSource(logger);
	const second = createAniListSource(logger);
	try {
		const { tracking, ...metadataOnly } = first;
		const { metadata, ...trackingOnly } = second;
		const sources = [trackingOnly, { ...metadataOnly, mappingBridge: false }];
		const registry = indexExternalSources(sources, "bangumi");
		expect(registry.metadataKeys).toEqual(["bangumi"]);
		expect(registry.defaultProvider).toBe("bangumi");
		expect(registry.bridgeProviders).toEqual(["anilist"]);
		expect(
			registry.trackingProviders.map((item) => item.descriptor.key),
		).toEqual(["anilist"]);
		expect(() => indexExternalSources(sources, "anilist")).toThrow(
			"Unknown default metadata provider",
		);
		expect(() => indexExternalSources([first, first], undefined)).toThrow(
			"duplicate",
		);
		expect(() =>
			indexExternalSources([{ ...first, key: "other" }], undefined),
		).toThrow("Invalid");
	} finally {
		await Promise.all([first.close(), second.close()]);
	}
});

test("an airing-only adapter needs no account, metadata or bridge", async () => {
	const rows = [{ mediaId: "42", episode: 2, airingAt: 123 }];
	const registry = indexCapabilities([
		{
			key: "airing",
			schedule: async () => ({ items: rows, page: 1, hasNextPage: false }),
			close: async () => {},
		},
	]);
	expect(registry.metadataSources).toEqual([]);
	expect(registry.trackingProviders).toEqual([]);
	expect(registry.bridgeProviders).toEqual([]);
	expect(
		await registry.schedules.get("airing")?.(
			["42"],
			{ start: 100, end: 200 },
			1,
			new AbortController().signal,
		),
	).toEqual({ items: rows, page: 1, hasNextPage: false });
});
