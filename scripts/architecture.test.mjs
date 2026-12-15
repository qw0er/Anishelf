import assert from "node:assert/strict";
import {
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	realpath,
	rm,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { checkArchitecture } from "./check-architecture.mjs";

test("resource consumers do not interpret directory roots or read the directory table", async () => {
	for (const module of [
		"modules/identity",
		"modules/metadata",
		"modules/tracking",
		"modules/catalog",
		"modules/identification",
		"modules/media",
		"modules/playback",
		"queries",
		"app/workflows",
	]) {
		const directory = new URL(`../apps/server/src/${module}/`, import.meta.url);
		for (const path of await readdir(directory, { recursive: true })) {
			if (!path.endsWith(".ts")) continue;
			const source = await readFile(new URL(path, directory), "utf8");
			assert.doesNotMatch(
				source,
				/\b(?:canonicalRoot|resourceRoot|resourceRootId|resourceRootEpoch|resolveRoot|assertRootEpoch|resourceRoots)\b/,
				`${module}/${path} must use Resources identities and capabilities`,
			);
		}
	}
});

async function scan(files) {
	const directory = await realpath(
		await mkdtemp(join(tmpdir(), "anishelf-architecture-")),
	);
	try {
		const sources = {
			"apps/server/src/shared/empty.ts": "export {};",
			"apps/web/src/empty.ts": "export {};",
			"apps/desktop/src/empty.ts": "export {};",
			"packages/anime-identification/src/empty.ts": "export {};",
			"packages/client-ui/src/empty.ts": "export {};",
			"packages/contracts/src/empty.ts": "export {};",
			"packages/client-core/src/empty.ts": "export {};",
			"packages/media-tools/src/empty.ts": "export {};",
			...files,
		};
		for (const [name, source] of Object.entries(sources)) {
			await mkdir(dirname(join(directory, name)), { recursive: true });
			await writeFile(join(directory, name), source);
		}
		const { summary } = await checkArchitecture(directory);
		return summary.violations.map((violation) => violation.rule.name);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
}

test("allows defaults, policy and public contracts, same-module implementation, and bootstrap composition", async () => {
	assert.deepEqual(
		await scan({
			"apps/server/src/modules/test/a/domain/model.ts":
				"export interface Value { id: string }",
			"apps/server/src/modules/test/a/policy.ts": "export const policy = 1;",
			"apps/server/src/modules/test/a/defaults.ts":
				"export const defaults = 2;",
			"apps/server/src/modules/test/a/public.ts":
				"export type { Value } from './domain/model.js';",
			"apps/server/src/modules/test/a/application/service.ts":
				"export const value = 1;",
			"apps/server/src/modules/test/b/application/service.ts":
				"import type { Value } from '../../a/public.js'; import { policy } from '../../a/policy.js'; import { defaults } from '../../a/defaults.js'; export const value: Value = { id: String(policy + defaults) };",
			"apps/server/src/modules/test/create.ts":
				"export { value } from './a/application/service.js';",
			"apps/server/src/app/bootstrap/main.ts":
				"export { value } from '../../modules/test/create.js';",
		}),
		[],
	);
});

test("business code cannot hide provider-specific branches behind neutral imports", async () => {
	await assert.rejects(
		scan({
			"apps/server/src/modules/tracking/application/targets.ts":
				"export const target = (provider: string) => provider === 'anilist';",
		}),
		/provider-independent-business/,
	);
	await assert.rejects(
		scan({
			"packages/client-ui/src/features/anime/tracking/example.ts":
				"export const provider = 'anilist';",
		}),
		/provider-independent-business/,
	);
});

test("download transfer stage excludes business collaborators", async () => {
	for (const target of [
		"catalog",
		"identification",
		"metadata",
		"tracking",
		"identity",
		"resources",
	]) {
		const violations = await scan({
			"apps/server/src/modules/acquisition/downloads/transfers/service.ts": `import type { Value } from '../../../${target}/public.js'; export type { Value };`,
			[`apps/server/src/modules/${target}/public.ts`]:
				"export interface Value { id: string }",
		});
		assert.ok(
			violations.includes(
				"download-transfers-do-not-import-business-consumers",
			),
		);
	}
});

test("new business roots reject embedded provider decisions", async () => {
	for (const root of [
		"modules/identity/domain",
		"modules/tracking/application",
		"modules/metadata/domain",
		"modules/catalog/domain",
		"modules/identification/domain",
		"queries/schedule",
		"queries/library",
		"queries/work-detail",
		"app/workflows",
	]) {
		await assert.rejects(
			scan({
				[`apps/server/src/${root}/rule.ts`]: 'export const key = "bangumi";',
			}),
			/provider-independent-business/,
		);
	}
});

test("composition owns adapters and page queries stay independent", async () => {
	const violations = await scan({
		"apps/server/src/modules/metadata/ports.ts":
			'export type { Result } from "../../integrations/first/client.js";',
		"apps/server/src/integrations/first/store.ts":
			'import "../../modules/metadata/infrastructure/store.js";',
		"apps/server/src/app/composition/bad.ts":
			'import "../../modules/metadata/infrastructure/store.js";',
		"apps/server/src/modules/metadata/infrastructure/store.ts": "export {};",
		"apps/server/src/integrations/first/client.ts":
			'export type { Result } from "../second/client.js";',
		"apps/server/src/integrations/second/client.ts":
			"export type Result = string;",
		"apps/server/src/queries/schedule/read.ts": 'import "../library/read.js";',
		"apps/server/src/queries/library/read.ts": "export {};",
		"apps/server/src/app/bootstrap/start.ts":
			'import "../../integrations/first/client.js";',
		"packages/client-ui/src/features/anime/schedule/read.ts":
			'import "../library/queries.js";',
		"packages/client-ui/src/features/anime/library/queries.ts": "export {};",
	});
	for (const name of [
		"business-no-integrations",
		"integration-isolation",
		"composition-uses-factories",
		"integration-uses-consumer-contracts",
		"query-isolation",
		"only-composition-selects-integrations",
		"schedule-independent-of-library",
	])
		assert.ok(violations.includes(name), name);
});

test("neutral acquisition contracts exclude provider configuration types", async () => {
	for (const root of [
		"acquisition/public",
		"acquisition/torrent-clients/public",
		"acquisition/sources/ports",
	]) {
		await assert.rejects(
			scan({
				[`apps/server/src/modules/${root}.ts`]:
					"export type QbittorrentOptions = string;",
			}),
			/provider-independent-business/,
		);
	}
});

test("identity reads raw evidence and keeps persistence private", async () => {
	const rules = await scan({
		"apps/server/src/modules/identity/application/check.ts":
			'import "../../consumer/public.js"; import "../infrastructure/store.js";',
		"apps/server/src/modules/identity/infrastructure/store.ts": "export {};",
		"apps/server/src/modules/identity/domain/rule.ts":
			'import "../application/check.js";',
		"apps/server/src/modules/consumer/public.ts": "export {};",
		"apps/server/src/modules/tracking/ports.ts":
			'import "../metadata/public.js";',
		"apps/server/src/modules/metadata/public.ts": "export {};",
	});
	for (const name of [
		"identity-independent-of-business-peers",
		"identity-inner-layers",
		"identity-domain-is-independent",
		"tracking-does-not-import-metadata",
	])
		assert.ok(rules.includes(name), name);
});

test("Metadata owns its range reader independently of Library and Tracking", async () => {
	const rules = await scan({
		"apps/server/src/modules/metadata/application/airing.ts":
			'import "../../consumer/public.js";import "../infrastructure/cache.js";',
		"apps/server/src/modules/metadata/domain/rule.ts":
			'import "../application/airing.js";',
		"apps/server/src/modules/metadata/infrastructure/cache.ts": "export {};",
		"apps/server/src/modules/consumer/public.ts": "export {};",
	});
	for (const name of [
		"metadata-independent-of-consumers",
		"metadata-inner-layers",
		"metadata-domain-is-independent",
	])
		assert.ok(rules.includes(name), name);
	for (const path of ["external-works/metadata/public.ts"])
		await assert.rejects(
			scan({ [`apps/server/src/modules/anime/${path}`]: "export {};" }),
			/retired-backend-path/,
		);
});

test("Tracking keeps membership independent of Catalog and storage implementations", async () => {
	const rules = await scan({
		"apps/server/src/modules/tracking/application/list.ts":
			'import "../../consumer/public.js"; import "../infrastructure/list.js";',
		"apps/server/src/modules/consumer/public.ts": "export {};",
		"apps/server/src/modules/tracking/infrastructure/list.ts": "export {};",
	});
	assert.ok(rules.includes("tracking-inner-layers"));
	assert.ok(rules.includes("tracking-independent-of-consumers"));
	await assert.rejects(
		scan({
			"apps/server/src/modules/anime/external-works/tracking/public.ts":
				"export {};",
		}),
		/retired-backend-path/,
	);
});

test("Catalog and Identification reject storage shortcuts and retired paths", async () => {
	const rules = await scan({
		"apps/server/src/modules/catalog/infrastructure/repository.ts":
			'import "../../metadata/persistence.js";',
		"apps/server/src/modules/metadata/persistence.ts": "export {};",
		"apps/server/src/modules/identification/release-assessment/application.ts":
			'import "../../catalog/public.js";',
		"apps/server/src/modules/catalog/public.ts": "export {};",
		"apps/server/src/modules/catalog/application/query.ts":
			'import "../infrastructure/repository.js";',
	});
	for (const rule of [
		"catalog-independent-of-consumers",
		"identification-only-reads-evidence",
		"catalog-identification-inner-layers",
	])
		assert.ok(rules.includes(rule), rule);
	for (const path of [
		"anime-catalog/public.ts",
		"identification/create.ts",
		"release-assessment/application.ts",
	])
		await assert.rejects(
			scan({ [`apps/server/src/modules/anime/${path}`]: "export {};" }),
			/retired-backend-path/,
		);
});

test("retired query paths stay closed", async () => {
	for (const path of ["anime-library/application/library.ts", "queries.ts"])
		await assert.rejects(
			scan({ [`apps/server/src/modules/anime/${path}`]: "export {};" }),
			/retired-backend-path/,
		);
});

test("workflows use owner APIs and stay outside retired aggregates", async () => {
	const violations = await scan({
		"apps/server/src/app/workflows/import.ts":
			'import "../../modules/catalog/create.js";',
		"apps/server/src/modules/catalog/create.ts": "export {};",
	});
	assert.ok(violations.includes("workflow-owner-boundaries"));
	for (const path of [
		"anime/public.ts",
		"anime/workflows/automatic-identification.ts",
		"anime/integration/identification-metadata.ts",
		"anime/release-assessment/ingestion.ts",
		"tracking/application/viewing.ts",
	]) {
		await assert.rejects(
			scan({ [`apps/server/src/modules/${path}`]: "export {};" }),
			/retired-backend-path/,
		);
	}
});

test("aggregate barrels and embedded provider implementations stay retired", async () => {
	for (const path of [
		"anime/index.ts",
		"external-works/index.ts",
		"metadata/anilist/client.ts",
		"tracking/bangumi/sdk.ts",
		"identity/id-mapping/index.ts",
		"acquisition/sources/jackett/client.ts",
		"acquisition/torrent-clients/qbittorrent/client.ts",
	]) {
		await assert.rejects(
			scan({ [`apps/server/src/modules/${path}`]: "export {};" }),
			/retired-backend-path/,
		);
	}
});

test("dynamic imports, adapter shortcuts and runtime cycles are checked", async () => {
	const violations = await scan({
		"apps/server/src/modules/acquisition/create.ts":
			'void import("../../integrations/jackett/client.js");',
		"apps/server/src/integrations/jackett/client.ts":
			'import "../../modules/acquisition/sources/infrastructure/request-gate.js";',
		"apps/server/src/modules/acquisition/sources/infrastructure/request-gate.ts":
			"export {};",
		"packages/anime-identification/src/a.ts": 'import "./b.js";',
		"packages/anime-identification/src/b.ts": 'import "./a.js";',
	});
	for (const rule of [
		"business-no-integrations",
		"integration-uses-consumer-contracts",
		"no-runtime-cycles",
	])
		assert.ok(violations.includes(rule), rule);
});

test("renaming a barrel cannot restore the aggregate API", async () => {
	await assert.rejects(
		scan({
			"apps/server/src/app/composition/works.ts":
				"export interface AnimeApi {}",
		}),
		/retired-backend-facade/,
	);
	await assert.rejects(
		scan({ "apps/server/src/app/composition/external-works.ts": "export {};" }),
		/retired-backend-path/,
	);
});
