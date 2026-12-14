import type { Logger } from "pino";
import type {
	BindIdentity,
	OfflineCorrespondenceLookup,
} from "../../../identity/public.js";
import { MetadataArtworkReader } from "./application/artwork.js";
import { EnrichmentCoordinator } from "./application/enrichment-coordinator.js";
import { MetadataEpisodes } from "./application/episodes.js";
import { MetadataLibraryTitles } from "./application/library-titles.js";
import { MetadataNameEnrichment } from "./application/name-enrichment.js";
import { MetadataSearch } from "./application/search.js";
import { MetadataSnapshots } from "./application/snapshots.js";
import { SourceMetadataApplication } from "./application/source-metadata.js";
import { createTitleReader } from "./application/title-reader.js";
import { MetadataTitles } from "./application/titles.js";
import { verificationSource } from "./application/verification-source.js";
import { MetadataWorkReader } from "./application/work-reader.js";
import { metadataDefaults } from "./defaults.js";
import { type TitleDisplayPreference, workTitle } from "./domain/model.js";
import { presentBanner } from "./domain/projection.js";
import { MetadataArtworkCache } from "./infrastructure/artwork.js";
import type {
	MetadataProvider,
	MetadataStore,
	SourceMetadataApi,
} from "./ports.js";
import type { MetadataModule } from "./public.js";

export async function createMetadataModule(options: {
	dataDir: string;
	bindIdentity: BindIdentity;
	artworkDir?: string;
	artworkDisabled?: boolean;
	store: MetadataStore;
	logger: Logger;
	fetch?: typeof fetch;
	providers: MetadataProvider[];
	defaultProvider: string;
	artworkHosts: readonly string[];
	defaultSearchProvider?: () => string;
	titleDisplayPreference?: () => TitleDisplayPreference;
	trackingProviders?: readonly string[];
	offlineMappings?: OfflineCorrespondenceLookup;
}): Promise<MetadataModule> {
	const artwork = new MetadataArtworkCache({
		hosts: options.artworkHosts,
		dataDir: options.dataDir,
		...(options.artworkDir ? { directory: options.artworkDir } : {}),
		...(options.artworkDisabled ? { disabled: true } : {}),
		store: options.store,
		logger: options.logger,
		...(options.fetch ? { fetch: options.fetch } : {}),
	});
	await artwork
		.initialize()
		.catch((err: unknown) =>
			options.logger?.warn(
				{ event: "metadata.artwork_directory_unavailable", err },
				"Artwork caching is unavailable.",
			),
		);
	const source = new SourceMetadataApplication({
		defaultProvider: options.defaultProvider,
		store: options.store,
		logger: options.logger,
		artwork,
		providers: options.providers,
	});
	return createMetadataApplication(
		source,
		options.store,
		options.bindIdentity,
		options.logger,
		options.defaultSearchProvider ?? (() => options.defaultProvider),
		options.titleDisplayPreference,
		options.trackingProviders,
		options.offlineMappings,
	);
}

/** Assemble internal collaborators once; consumers receive only their required capability. */
export function createMetadataApplication(
	source: SourceMetadataApi,
	store: MetadataStore,
	bindIdentity: BindIdentity,
	logger?: Logger,
	defaultSearchProvider: () => string = () => source.providers()[0]?.key ?? "",
	titleDisplayPreference: () => TitleDisplayPreference = () => "native",
	trackingProviders: readonly string[] = [],
	offlineMappings?: OfflineCorrespondenceLookup,
): MetadataModule {
	const { identities, correspondence } = bindIdentity(
		verificationSource(source),
		offlineMappings,
	);
	const titles = new MetadataTitles(titleDisplayPreference);
	const coordinator = new EnrichmentCoordinator(source, correspondence, logger);
	const enrichments = new MetadataNameEnrichment(
		coordinator,
		createTitleReader(source),
	);
	const snapshots = new MetadataSnapshots(
		source,
		store,
		identities,
		logger,
		(capability) =>
			capability === enrichments.capability
				? enrichments.policyVersion
				: undefined,
	);
	const works = new MetadataWorkReader(
		source,
		identities,
		snapshots,
		enrichments,
	);
	const episodes = new MetadataEpisodes(
		source.episodes.bind(source),
		identities,
		coordinator,
		correspondence,
		titleDisplayPreference,
	);
	const libraryTitles = new MetadataLibraryTitles({
		store,
		...(logger ? { logger } : {}),
		load: async (reference, signal, preference) => {
			const current = source.current(reference);
			const value = await works.get(
				identities.referenceForExternal(reference),
				{
					signal,
					...(current &&
					(current.stale || current.refreshing || current.refreshError)
						? { refresh: true }
						: {}),
				},
				{
					timeoutMs: metadataDefaults.nameVerificationTimeoutMs,
					throwOnFailure: true,
				},
				{ titles: [preference] },
			);
			if (value.stale || value.refreshError)
				throw new Error("Fresh title evidence is temporarily unavailable.");
			return value;
		},
	});
	const search = new MetadataSearch(
		source,
		identities,
		snapshots,
		logger,
		defaultSearchProvider,
		enrichments,
		titleDisplayPreference,
	);
	const artwork = new MetadataArtworkReader(
		source,
		identities,
		snapshots,
		works,
	);
	logger?.debug(
		{ event: "metadata.services_configured" },
		"Metadata content, identity and snapshot services configured.",
	);
	return {
		resolveReference: identities.resolveReference.bind(identities),
		search: async (...args) => titles.page(await search.search(...args)),
		get: async (...args) =>
			presentBanner(titles.envelope(await works.get(...args))),
		current: (reference) => {
			const value = works.current(reference);
			return value ? presentBanner(titles.envelope(value)) : null;
		},
		relations: async (...args) =>
			titles.relations(await works.relations(...args)),
		episodes: episodes.read.bind(episodes),
		airing: works.airing.bind(works),
		snapshot: (id) => {
			const value = titles.snapshot(snapshots.snapshot(id));
			return value.kind === "detail" ? presentBanner(value) : value;
		},
		retain: source.retain.bind(source),
		release: source.release.bind(source),
		artwork: artwork.artwork.bind(artwork),
		snapshotArtwork: artwork.snapshotArtwork.bind(artwork),
		readArtwork: source.readArtwork.bind(source),
		cachedArtworkId: artwork.cachedArtworkId.bind(artwork),
		identities,
		libraryTitles,
		correspondence: {
			cachedPeer: correspondence.cachedTrackingPeer.bind(correspondence),
			verifyPeer: correspondence.verifyTrackingPeer.bind(correspondence),
		},
		targetMetadata: {
			resolveExternalReference:
				identities.resolveExternalReference.bind(identities),
			summary: async (reference, opts) => {
				try {
					const cached = source.current(reference);
					const entry =
						cached && !cached.stale
							? cached
							: opts?.cachedOnly
								? cached
								: await source.get(reference, {
										...(opts?.signal ? { signal: opts.signal } : {}),
									});
					if (!entry) return null;
					const data = entry.data;
					return {
						title: workTitle(
							data.titles,
							data.titles[0]?.value ?? reference.id,
							titleDisplayPreference(),
						),
						year: data.year,
						format: data.format,
						episodeCount: data.episodeCount,
						coverUrl: data.coverUrl,
					};
				} catch {
					return null;
				}
			},
		},
		providers: () =>
			source.providers().map(({ key, name }) => ({
				key,
				name,
				metadata: true as const,
				tracking: trackingProviders.includes(key),
			})),
		close: async () => {
			await libraryTitles.close();
			await source.close();
		},
	};
}
