import { expect, test } from "vitest";
import {
	evaluateParsingCorpus,
	loadParsingCorpus,
} from "../../../support/anime-parsing-corpus.js";

const corpus = await loadParsingCorpus();

test("every corpus filename preserves local evidence directly through the production parser", () => {
	const report = evaluateParsingCorpus(corpus);
	expect(report.summary.runtimeErrors).toBe(0);
	expect(report.rows).toHaveLength(corpus.cases.length);
	for (const row of report.rows) {
		expect(row.evidence?.relativePath).toBe(row.relativePath);
		expect(row.evidence?.inputs.map((input) => input.mode)).toEqual(
			expect.arrayContaining(["basename", "path", "together"]),
		);
		for (const input of row.evidence?.inputs ?? [])
			for (const element of input.elements)
				expect(Number.isInteger(element.position)).toBe(true);
	}
});
