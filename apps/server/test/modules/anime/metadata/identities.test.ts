import { createHash } from "node:crypto";
import { expect, test, vi } from "vitest";
import { ApplicationDatabase } from "../../../../src/app/bootstrap/database.js";
import { SourceMetadataApplication as MetadataApplication } from "../../../../src/modules/anime/external-works/metadata/application/source-metadata.js";
import { createMetadataApplication as createPublicMetadata } from "../../../../src/modules/anime/external-works/metadata/create.js";
import { metadataDefaults } from "../../../../src/modules/anime/external-works/metadata/defaults.js";
import { MetadataError } from "../../../../src/modules/anime/external-works/metadata/public.js";
import { createIdentityModule } from "../../../../src/modules/identity/create.js";

import {
	cleanups,
	logger,
	reference,
	setup,
	setupTestLifecycle,
	transport,
} from "./support/metadata-fixture.js";

setupTestLifecycle();

test("public metadata uses durable project identities across search, detail, snapshots and restart", async () => {
	const { application, publicMetadata, database, dir, fetcher } = await setup(
		transport(),
		undefined,
		true,
	);
	const search = await publicMetadata.search({ query: "Frieren" });
	const identity = search.data.items[0]?.reference;
	expect(identity).toEqual({ id: expect.any(String) });
	expect(identity?.id).not.toBe(reference.id);
	if (!identity) throw new Error("Missing metadata identity");
	const detail = await publicMetadata.get(identity);
	expect(detail.data.reference).toEqual(identity);
	expect(publicMetadata.current(identity)?.data.reference).toEqual(identity);
	expect(publicMetadata.snapshot(detail.snapshotId).data).toEqual(detail.data);
	expect(detail.data.coverUrl).toBe(
		`/api/metadata/${identity.id}/artwork/cover/image`,
	);
	expect(detail.data).not.toHaveProperty("siteUrl");
	expect(detail.data).not.toHaveProperty("providerUpdatedAt");
	expect(detail.data.unavailableFields).toContain("bannerUrl");
	for (const result of [
		search,
		detail,
		publicMetadata.snapshot(search.snapshotId),
	]) {
		const value = JSON.stringify(result);
		expect(value).toContain('"provider":"anilist"');

		expect(value).not.toContain("bannerImage");
	}
	// Identities are not evictable search/snapshot evidence.
	database.metadata.prune(0, 0);
	const reopened = ApplicationDatabase.open(dir);
	try {
		const projection = createPublicMetadata(
			application,
			reopened.metadata,
			createIdentityModule(reopened.identity),
		);
		expect(projection.resolveReference("154587")).toEqual(identity);
		expect(projection.identities.externalReference(identity)).toEqual(
			reference,
		);
	} finally {
		reopened.close();
	}
	expect(fetcher).toHaveBeenCalledTimes(2);
});

test("relations and airing snapshots use project references and episode identities", async () => {
	const { database, provider, publicMetadata } = await setup();
	const identity = publicMetadata.resolveReference(reference.id);
	const animeOnlyCacheKey = createHash("sha256")
		.update(
			JSON.stringify([
				provider.capabilities.key,
				provider.capabilities.version,
				metadataDefaults.projectionVersion,
				"relations",
				{ reference, page: 1, perPage: 25 },
			]),
		)
		.digest("hex");
	const now = Date.now();
	database.metadata.save({
		id: "anime-only-relations",
		key: animeOnlyCacheKey,
		kind: "relations",
		failure: null,
		fetchedAt: now,
		accessedAt: now,
		expiresAt: now + 60_000,
		data: { items: [], page: 1, perPage: 25, hasNextPage: false },
	});
	const relations = await publicMetadata.relations(identity);
	expect(relations.data.items).toMatchObject([
		{
			work: {
				reference: publicMetadata.resolveReference("200"),
				provider: "anilist",
			},
		},
		{ external: { url: "https://anilist.co/manga/300" } },
	]);
	expect(publicMetadata.snapshot(relations.snapshotId).data).toEqual(
		relations.data,
	);
	const airing = await publicMetadata.airing(identity);
	expect(airing.data.items).toEqual([
		{ id: "1", episode: 1, airingAt: 1700000000000 },
	]);
	expect(publicMetadata.snapshot(airing.snapshotId).data).toEqual(airing.data);
});

test("public metadata hides source failure messages while preserving retry semantics", async () => {
	const { publicMetadata, application } = await setup();
	vi.spyOn(application, "get").mockRejectedValueOnce(
		new MetadataError({
			code: "rate-limited",
			message: "AniList request failed at https://anilist.co/internal",
			retryAt: 12345,
		}),
	);
	await expect(
		publicMetadata.get(publicMetadata.resolveReference("154587")),
	).rejects.toMatchObject({
		failure: {
			code: "rate-limited",
			retryAt: 12345,
			message: "Metadata could not be loaded. Retry shortly.",
		},
	});
});

test("different configured sources produce the same project contract without source selectors", async () => {
	const { application, database, artwork, provider } = await setup();
	const raw = (await application.get(reference)).data;
	const alternateReference = {
		provider: "alternate",
		mediaType: "anime",
		id: "42",
	} as const;
	const alternateWork = { ...raw, reference: alternateReference };
	const alternate = {
		capabilities: { ...provider.capabilities, key: "alternate" },
		resolveReference: (value: string) =>
			value === "https://example.com/work/42" ? alternateReference : null,
		search: async () => ({
			data: {
				items: [alternateWork],
				page: 1,
				perPage: 10,
				hasNextPage: false,
			},
		}),
		get: async () => ({ data: alternateWork }),
		relations: async () => ({
			data: { items: [], page: 1, perPage: 25, hasNextPage: false },
		}),
		airing: async () => ({
			data: { items: [], page: 1, perPage: 25, hasNextPage: false },
		}),
	};
	const source = new MetadataApplication({
		defaultProvider: "alternate",
		store: database.metadata,
		providers: [alternate, provider],
		artwork,
		logger,
	});
	cleanups.push(() => source.close());
	const api = createPublicMetadata(
		source,
		database.metadata,
		createIdentityModule(database.identity),
	);
	const search = await api.search({ query: "Frieren" });
	const found = search.data.items[0]?.reference;
	expect(api.resolveReference("https://example.com/work/42")).toEqual(found);
	if (!found) throw new Error("Missing work");
	const alternateDetail = await api.get(found);
	const other = api.resolveReference("https://anilist.co/anime/154587");
	const otherDetail = await api.get(other);
	expect(found).not.toEqual(other);
	expect(Object.keys(alternateDetail.data).sort()).toEqual(
		Object.keys(otherDetail.data).sort(),
	);
	expect(search.data.items[0]?.provider).toBe("alternate");
	expect(alternateDetail.data.provider).toBe("alternate");
});
