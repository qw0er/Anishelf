import { expect, test, vi } from "vitest";
import {
	evaluateReleaseCorpus,
	frierenSeasonPackFixture,
	loadReleaseCorpus,
} from "../../../support/anime-release-corpus.js";

const corpus = await loadReleaseCorpus();
const frieren = frierenSeasonPackFixture(corpus);

test("existing synthetic subscription boundaries pass the production assessor offline", () => {
	const fetch = vi
		.spyOn(globalThis, "fetch")
		.mockRejectedValue(new Error("Offline test."));
	try {
		const report = evaluateReleaseCorpus({
			...corpus,
			cases: corpus.cases.filter((entry) => entry.kind === "synthetic"),
		});
		expect(report.summary).toMatchObject({
			total: 8,
			passed: 8,
			runtimeErrors: 0,
		});
		expect(fetch).not.toHaveBeenCalled();
	} finally {
		fetch.mockRestore();
	}
});

test("every real publication receives attribute evaluation even if it is ineligible", () => {
	const report = evaluateReleaseCorpus(corpus);
	expect(report.summary.runtimeErrors).toBe(0);
	for (const row of report.rows) expect(row.actual?.attributes).toBeDefined();
});

test.each([
	frieren.title,
	"[G] Sousou no Frieren S2 - 01-10 [1080p]",
	"[G] Sousou no Frieren S2 - 01–10 [1080p]",
	"[G] Sousou no Frieren Season 2 - 01–10 [1080p]",
	"[G] Sousou no Frieren S02E01-E10 [1080p]",
	"[G] Sousou no Frieren S2 - 01~10 [1080p]",
	"[G] Sousou no Frieren S2 [1080p]",
	"[G] Sousou no Frieren S2 合集 [1080p]",
])("shortlists %s without claiming a single episode", (title) => {
	expect(frieren.assessReleaseTitle(title, frieren.target)).toMatchObject({
		inspectionCandidate: true,
		eligible: false,
		episode: null,
		reasons: ["pack_requires_inspection"],
	});
});

test("END allows a confirmed single finale and an unrelated pack is not shortlisted", () => {
	expect(
		frieren.assessReleaseTitle(
			"[G] Sousou no Frieren Season 2 - E10 END [1080p]",
			frieren.target,
		),
	).toMatchObject({ inspectionCandidate: true, eligible: true, episode: 10 });
	for (const title of [
		"[G] Other Anime S2 [Batch]",
		"[G] Sousou no Frieren S3 [Batch]",
		"[G] Sousou no Frieren S2 OVA - 01",
	])
		expect(
			frieren.assessReleaseTitle(title, frieren.target),
			title,
		).toMatchObject({ inspectionCandidate: false, eligible: false });
});

test("a numbered work title and a pack word within a group name leave a single eligible", () => {
	const target = {
		...frieren.target,
		work: {
			...frieren.target.work,
			titles: ["86"],
			titleVariants: [
				{ value: "86", kind: "primary" as const, language: null },
			],
			season: null,
		},
	};
	expect(
		frieren.assessReleaseTitle("[合集字幕组] 86 - 03 [1080p]", target),
	).toMatchObject({ inspectionCandidate: true, eligible: true, episode: 3 });
});
