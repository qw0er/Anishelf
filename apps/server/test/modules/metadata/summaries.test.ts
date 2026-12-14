import { expect, test } from "vitest";
import {
	reference,
	setup,
	setupTestLifecycle,
} from "../anime/metadata/support/metadata-fixture.js";

setupTestLifecycle();

test("summary ingestion validates source identity and cached reads include misses without provider calls", async () => {
	const { database, fetcher } = await setup();
	const { summaries } = database.metadata;
	const key = "anilist:anime:154587";
	const missing = "anilist:anime:2";
	const summary = {
		reference,
		titles: [{ kind: "native" as const, value: "Example", language: null }],
		format: null,
		year: 2023,
		episodeCount: null,
		coverUrl: null,
		status: null,
		nextAiringEpisode: null,
	};
	expect(() =>
		summaries.ingest(
			[
				summary,
				{ ...summary, reference: { ...reference, provider: "metadata" } },
			],
			100,
		),
	).toThrow();
	expect(summaries.readMany([key]).get(key)).toBeNull();
	summaries.ingest([summary], 100);
	summaries.ingest([{ ...summary, year: 2022 }], 90);
	const result = summaries.readMany([key, missing]);
	expect(result.get(key)).toMatchObject({ year: 2023, fetchedAt: 100 });
	expect(result.get(missing)).toBeNull();
	expect(fetcher).not.toHaveBeenCalled();
});
