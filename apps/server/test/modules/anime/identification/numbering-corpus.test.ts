import { expect, test } from "vitest";
import {
	evaluateNumberingCorpus,
	loadNumberingCorpus,
} from "../../../support/anime-numbering-corpus.js";

const corpus = await loadNumberingCorpus();
function sample(batch = "bounded-range") {
	const cases = corpus.cases.filter(
		(entry) => entry.group === "rules" && entry.batch === batch,
	);
	if (!cases.length) throw new Error("Missing numbering batch.");
	return structuredClone({ ...corpus, cases });
}

test("all comparable corpus labels pass production mapping without shrinking denominators", () => {
	const report = evaluateNumberingCorpus(corpus);
	expect(report.summary).toMatchObject({
		failed: 0,
		runtimeErrors: 0,
	});
	expect(report.summary.passed).toBe(report.summary.evaluated);
	expect(report.summary.offset.correct).toBe(report.summary.offset.total);
});

test("records independent raw and local numbers with directory-anchor provenance", () => {
	const report = evaluateNumberingCorpus(sample("agreed-anchors"));
	const row = report.rows.find((row) => row.id === "rule:agreed-anchors:2");
	expect(row?.rawEpisodes).toEqual(["15"]);
	expect(row?.actual).toEqual({
		targets: [{ kind: "regular", number: "3" }],
		resolved: true,
		offset: -12,
	});
	expect(
		row?.mapping?.numbering?.anchors.map((anchor) => anchor.fileId),
	).toEqual(["rule:agreed-anchors:0", "rule:agreed-anchors:1"]);
});

test.each([
	"conflicting-anchors",
	"cross-directory",
	"unrelated-leaf",
	"duplicate-anchor",
])("keeps %s unresolved without an invented offset", (batch) => {
	const report = evaluateNumberingCorpus(sample(batch));
	const row = report.rows.find((row) => row.expected !== null);
	expect(row?.actual).toEqual({ targets: [], resolved: false, offset: null });
	expect(report.summary.failed).toBe(0);
});
