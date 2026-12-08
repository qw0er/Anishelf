import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import type { ReviewGroup } from "../../../../src/modules/anime/anime-catalog/domain/model.js";
import { createHttpApp } from "../../../support/http.js";
import { updateResourceSettings } from "../../../support/settings.js";
import {
	cleanups,
	confirm,
	fixture,
	logger,
	project,
	required,
	setupTestLifecycle,
} from "./support/anime-catalog-fixture.js";

setupTestLifecycle();

const grouped = { decision: "pending", grouped: true } as const;

function mappings(items: ReviewGroup["items"], offset = 0) {
	return items.map((item) => ({
		reviewId: item.id,
		revision: item.revision,
		targets: [{ kind: "regular" as const, number: item.episode }],
		offset,
		reason: "Group review",
	}));
}

test("the pending queue groups the full season before paging and serves bounded group pages", async () => {
	const f = await fixture([
		...Array.from(
			{ length: 103 },
			(_, index) =>
				`season/Unknown Show S02E${String(index + 1).padStart(3, "0")}.mkv`,
		),
		"Unrelated - 01.mkv",
	]);
	const app = createHttpApp({
		catalog: f.catalog,
		config: { host: "localhost", port: 80 },
		logger,
	});
	cleanups.push(() => app.close());
	const list = await app.inject(
		"/api/catalog/reviews?decision=pending&grouped=1&perPage=1",
	);
	expect(list.statusCode).toBe(200);
	expect(list.headers["cache-control"]).toBe("no-store");
	expect(list.json()).toMatchObject({
		items: [],
		groups: [
			{
				title: "Unknown Show",
				season: "2",
				directory: "season",
				fileCount: 103,
			},
		],
		hasNextPage: true,
	});
	expect(list.json().total).toBeUndefined();
	expect(
		await f.catalog.reviews({ ...grouped, page: 2, perPage: 1 }),
	).toMatchObject({
		items: [{ relativePath: "Unrelated - 01.mkv" }],
		groups: [],
		hasNextPage: false,
	});
	const summary = list.json().groups[0];
	const detail = await app.inject(`/api/catalog/reviews/groups/${summary.id}`);
	expect(detail.statusCode).toBe(200);
	const first = detail.json<ReviewGroup>();
	expect(first.items).toHaveLength(100);
	expect(first.total).toBe(103);
	expect(first.items[0]).toMatchObject({
		episode: "1",
		titleSource: "filename",
	});
	expect(first.hasNextPage).toBe(true);
	expect(first).not.toHaveProperty("suggestedWork");
	expect(
		(await f.catalog.review(required(first.items[0]).id)).proposals,
	).toEqual([]);
	const last = await f.catalog.reviewGroup(summary.id, 2);
	expect(last.items.map((item) => item.episode)).toEqual(["101", "102", "103"]);
	expect(last.total).toBe(103);
	expect(last.hasNextPage).toBe(false);
	const ungrouped = await f.catalog.reviews({ decision: "pending" });
	expect(ungrouped.items).toHaveLength(20);
	expect(ungrouped.groups).toBeUndefined();
});

test("group identity preserves roots, directories, season and part and recovers legacy directory evidence", async () => {
	const f = await fixture([
		"shared/Foo S02E01.mkv",
		"shared/Foo S02E03.mkv",
		"shared/Foo S02E03 v2.mkv",
		"shared/Foo S01E04.mkv",
		"shared/Foo Part 2 - 05.mkv",
		"shared/Foo - 06.mkv",
		"shared/Foo SP01.mkv",
		"shared/Foo - 08-09.mkv",
		"shared/Foo S02E04 (S01E01).mkv",
		"other/Foo S02E04.mkv",
		"Bare/Season 02/01.mkv",
		"Bare/Season 02/03.mkv",
		"Downloads/01.mkv",
		"Downloads/02.mkv",
	]);
	const legacy = f.automatic
		.getResults()
		.filter((result) => result.source.relativePath.startsWith("Bare"))
		.map((result) => {
			const {
				titleSources: _titles,
				selectedEpisodes: _numbers,
				...evidence
			} = result.evidence;
			return { ...result, evidence };
		});
	const other = join(f.base, "other-root");
	await mkdir(join(other, "shared"), { recursive: true });
	await writeFile(join(other, "shared", "Foo S02E02.mkv"), "other root");
	await updateResourceSettings(f.library, { resourceRoots: [f.root, other] });
	await f.library.waitForCompletion();
	await f.automatic.waitForCompletion();
	await f.catalog.publish(
		legacy,
		[required(legacy[0]).source.scopeId],
		undefined,
		legacy.map((entry) => entry.source.fileId),
	);

	const page = await f.catalog.reviews(grouped);
	expect(page.groups).toHaveLength(2);
	const foo = required(page.groups?.find((group) => group.title === "Foo"));
	const bare = required(page.groups?.find((group) => group.title === "Bare"));
	expect(foo).toMatchObject({ season: "2", directory: "shared", fileCount: 3 });
	expect(bare).toMatchObject({
		season: "2",
		directory: "Bare/Season 02",
		fileCount: 2,
	});
	expect(page.items).toHaveLength(10);
	const group = await f.catalog.reviewGroup(foo.id);
	expect(
		group.items.map(({ episode, duplicate }) => [episode, duplicate]),
	).toEqual([
		["1", false],
		["3", true],
		["3", true],
	]);
	const numbered = await f.catalog.reviewGroup(bare.id);
	expect(numbered.items).toMatchObject([
		{ episode: "1", titleSource: "directory" },
		{ episode: "3", titleSource: "directory" },
	]);
});

test("agreed confirmed siblings suggest a target and selected pending rows confirm together", async () => {
	const f = await fixture(["Foo - 13.mkv", "Foo - 14.mkv", "Foo - 16.mkv"]);
	const group = required((await f.catalog.reviews(grouped)).groups?.[0]);
	const initial = await f.catalog.reviewGroup(group.id);
	const matched = await confirm(
		f,
		Promise.resolve(mappings(initial.items.slice(0, 1), -12)),
	);
	const remaining = await f.catalog.reviewGroup(group.id);
	expect(remaining.items.map((item) => item.episode)).toEqual(["14", "16"]);
	expect(remaining.suggestedWork?.reference).toEqual(project(f));
	const preview = await f.catalog.preview({
		reference: project(f),
		rows: mappings(remaining.items, -12),
	});
	expect(preview.rows.map((row) => row.targets[0]?.number)).toEqual(["2", "4"]);
	const result = await f.catalog.confirm({
		previewId: preview.id,
		operationKey: "group-confirm",
		replace: false,
	});
	expect(result.workId).toBe(matched.workId);
	expect(result.reviewIds).toEqual(remaining.items.map((item) => item.id));
	expect(await f.catalog.reviews(grouped)).toMatchObject({
		groups: [],
		items: [],
	});
	await expect(f.catalog.reviewGroup(group.id)).rejects.toMatchObject({
		code: "CATALOG_NOT_FOUND",
	});
});

test.each(["missing", "confirmed"])(
	"a %s member cannot leave a grouped confirmation partially applied",
	async (change) => {
		const f = await fixture(["Foo - 01.mkv", "Foo - 02.mkv", "Foo - 03.mkv"]);
		const summary = required((await f.catalog.reviews(grouped)).groups?.[0]);
		const group = await f.catalog.reviewGroup(summary.id);
		const last = required(group.items.at(-1));
		const preview = await f.catalog.preview({
			reference: project(f),
			rows: mappings(group.items),
		});
		if (change === "missing") await rm(join(f.root, last.filename));
		else await confirm(f, Promise.resolve(mappings([last])));
		await expect(
			f.catalog.confirm({
				previewId: preview.id,
				operationKey: "group-conflict",
				replace: false,
			}),
		).rejects.toMatchObject({ code: "CATALOG_CONFLICT" });
		const pending = await f.catalog.reviewGroup(summary.id);
		expect(pending.items.map((item) => item.episode)).toEqual(["1", "2"]);
		expect(
			(await f.catalog.reviews({ decision: "confirmed" })).items,
		).toHaveLength(change === "confirmed" ? 1 : 0);
	},
);
