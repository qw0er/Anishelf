import pino from "pino";
import { expect, test, vi } from "vitest";
import { ApplicationDatabase } from "../../../src/app/bootstrap/database.js";
import * as schema from "../../../src/app/schema.js";
import { createMappingAdapter } from "../../../src/integrations/id-mapping/create.js";
import {
	createIdentityModule,
	createOfflineCandidates,
} from "../../../src/modules/identity/create.js";
import { metadataReferences } from "../../../src/modules/identity/persistence.js";

test("the application and registry use a single durable table and keep provider keys distinct", () => {
	expect(schema.metadataReferences).toBe(metadataReferences);
	const db = ApplicationDatabase.openMemory();
	try {
		const { identities } = createIdentityModule(db.identity)({
			providers: () => [],
			current: () => null,
			get: vi.fn(),
			search: vi.fn(),
			resolveReference: (id, provider = "first") => ({
				provider,
				id,
				mediaType: "anime",
			}),
		});
		const one = identities.resolveReference("first:anime:42");
		const two = identities.resolveReference("second:anime:42");
		expect(one).not.toEqual(two);
		expect(identities.resolveReference(one.id)).toEqual(one);
		expect(identities.resolveExternalReference(two.id)).toEqual({
			provider: "second",
			mediaType: "anime",
			id: "42",
		});
		expect(identities.externalReference(one, "second")).toBeNull();
		const refs = identities.references(one);
		expect(refs).toHaveLength(1);
		expect(
			db.identity.projectIds([
				{ provider: "first", providerId: "42" },
				{ provider: "second", providerId: "42" },
			]),
		).toEqual(
			new Map([
				["first:anime:42", one.id],
				["second:anime:42", two.id],
			]),
		);
	} finally {
		db.close();
	}
});

test("an unavailable mapping cache cannot start a sync or manufacture a peer", async () => {
	const findEdges = vi.fn(() => {
		throw new Error("cache unavailable");
	});
	const fetch = vi.fn();
	const adapter = createMappingAdapter({
		logger: pino({ enabled: false }),
		cacheReady: false,
		fetch,
		store: {
			findEdges,
			dataset: vi.fn(),
			replaceDataset: vi.fn(),
			saveDatasetState: vi.fn(),
		},
	});
	try {
		adapter.start();
		const candidates = createOfflineCandidates(adapter, []);
		expect(
			candidates.lookup({ provider: "first", id: "42" }, "second"),
		).toEqual({ candidates: [], conflicted: false });
		expect(findEdges).not.toHaveBeenCalled();
		expect(fetch).not.toHaveBeenCalled();
	} finally {
		await adapter.close();
	}
});
