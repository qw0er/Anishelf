import pino from "pino";
import { expect, test } from "vitest";
import { createAniListSource } from "../../../src/modules/anime/external-works/adapters/anilist.js";
import { createBangumiSource } from "../../../src/modules/anime/external-works/adapters/bangumi.js";
import { indexExternalSources } from "../../../src/modules/anime/external-works/sources.js";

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
