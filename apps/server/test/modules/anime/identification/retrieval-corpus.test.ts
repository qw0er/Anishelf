import { identificationSearchQueries } from "@anishelf/anime-identification";
import { expect, test, vi } from "vitest";
import {
	evaluateRetrievalCorpus,
	loadRetrievalCorpus,
} from "../../../support/anime-retrieval-corpus.js";

const corpus = await loadRetrievalCorpus();

test("six common cases replay real search IDs without network access", () => {
	const fetch = vi
		.spyOn(globalThis, "fetch")
		.mockRejectedValue(new Error("Offline only."));
	try {
		expect(evaluateRetrievalCorpus(corpus)).toMatchObject({
			total: 6,
			passed: 6,
			failed: 0,
			positives: 5,
			recalled: 5,
			missingRequests: 0,
		});
		expect(fetch).not.toHaveBeenCalled();
	} finally {
		fetch.mockRestore();
	}
});

test("query planning preserves production order, deduplication and the three-query budget", () => {
	expect(
		identificationSearchQueries({
			titles: ["Ocean", "Ocean", "海洋", "Other"],
			seasons: ["02"],
			parts: ["2"],
		}),
	).toEqual(["Ocean", "Ocean Season 2", "Ocean Part 2"]);
	expect(
		identificationSearchQueries({
			titles: ["Ocean"],
			seasons: ["1", "2"],
			parts: [],
		}),
	).toEqual(["Ocean"]);
});
