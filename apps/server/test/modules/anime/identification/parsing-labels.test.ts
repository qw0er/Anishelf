import { expect, test } from "vitest";
import {
	evaluateParsingCorpus,
	loadParsingCorpus,
} from "../../../support/anime-parsing-corpus.js";

const corpus = await loadParsingCorpus();

test("production parsing satisfies representative real-source title, Part, year and revision assertions", () => {
	const ids = [
		"web-demon-revision",
		"web-major-season",
		"web-eighty-six",
		"web-raw-number-only",
		"web-attack-part2",
		"web-chainsaw-part1",
		"web-solo-year",
	];
	const input = {
		...corpus,
		cases: corpus.cases.filter((entry) => ids.includes(entry.id)),
	};
	const report = evaluateParsingCorpus(input);
	expect(report.summary).toMatchObject({
		total: 7,
		passed: 7,
		failed: 0,
		runtimeErrors: 0,
	});
});
