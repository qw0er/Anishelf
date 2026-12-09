import { expect, test } from "vitest";
import {
	evaluateDiscoveryCorpus,
	loadDiscoveryCorpus,
} from "../../../support/acquisition-discovery-corpus.js";

const corpus = await loadDiscoveryCorpus();

test("six discovery scenarios exercise production transport and search offline", async () => {
	const report = await evaluateDiscoveryCorpus(corpus);
	expect(report).toMatchObject({ total: 6, passed: 6, failed: 0 });
	expect(
		report.rows.find((row) => row.id === "later-page")?.candidateIds,
	).toEqual(["unrelated", "frieren-2"]);
});
