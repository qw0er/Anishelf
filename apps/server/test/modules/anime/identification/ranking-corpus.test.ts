import { expect, test } from "vitest";
import {
	evaluateRankingCorpus,
	loadRankingCorpus,
} from "../../../support/anime-ranking-corpus.js";

const corpus = await loadRankingCorpus();

test("runs production ranking on frozen inputs from each candidate pool", () => {
	const cases = corpus.pools.map((pool) => {
		const entry = corpus.cases.find((entry) => entry.poolId === pool.id);
		if (!entry) throw new Error("Missing pool input.");
		return entry;
	});
	const report = evaluateRankingCorpus({ ...corpus, cases });
	expect(report.summary).toMatchObject({
		total: 2,
		evaluated: 2,
		unscored: 0,
		runtimeErrors: 0,
	});
	expect(report.rows).toHaveLength(2);
	for (const row of report.rows) {
		expect(row.candidates.length).toBeGreaterThan(0);
		expect(row.candidates.length).toBeLessThanOrEqual(10);
		for (const candidate of row.candidates) {
			expect(candidate.workId).not.toBeNull();
			expect(Number.isFinite(candidate.score)).toBe(true);
		}
	}
});
