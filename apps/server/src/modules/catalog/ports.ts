import type { IdentificationResult } from "@anishelf/anime-identification";
import type { MetadataApi } from "../metadata/public.js";
import type {
	RegisteredSource,
	SourceIdentity,
	SourceRegistry,
} from "../resources/public.js";
import type {
	Association,
	CatalogQuery,
	ConfirmationResult,
	LocalEpisode,
	LocalWork,
	MetadataLink,
	Page,
	ReviewRecord,
} from "./domain/model.js";
import type { ReviewGroupCandidate } from "./domain/review-groups.js";

export interface CatalogDescription {
	providerTitle: string;
	titles: import("../metadata/public.js").MetadataTitle[];
	format: string | null;
	year: number | null;
	episodeCount: number | null;
	status: string | null;
	nextAiringEpisode: number | null;
	nextAiringAt: number | null;
}
export interface CatalogDescriptions {
	readMany(
		keys: readonly string[],
	): ReadonlyMap<string, CatalogDescription | null>;
}
type CatalogEvidence = Pick<MetadataApi, "snapshot" | "retain" | "release">;
export interface CatalogMetadata
	extends CatalogEvidence,
		Pick<MetadataApi, "get" | "current" | "snapshotArtwork" | "readArtwork"> {}
export interface CatalogStore extends SourceRegistry {
	transaction<T>(operation: (store: CatalogStore) => T): T;
	publish(
		scopeIds: readonly string[],
		items: {
			source: RegisteredSource;
			result: IdentificationResult;
			identificationFingerprint?: string | null;
		}[],
		fileIds?: readonly string[],
	): void;
	reusableIdentification(
		sources: readonly SourceIdentity[],
		fingerprint: string,
	): IdentificationResult[] | undefined;
	review(id: string): ReviewRecord | null;
	priorAcquisition(fileId: string, scopeId: string): ReviewRecord | null;
	reviews(
		scopeIds: readonly string[],
		decision: ReviewRecord["decision"] | undefined,
		page: number,
		perPage: number,
		reference?: MetadataLink["reference"],
		options?: {
			availableOnly?: boolean;
			excludedIds?: readonly string[];
			includeTotal?: boolean;
		},
	): Page<ReviewRecord>;
	countPendingReviews(scopeIds: readonly string[]): number;
	reviewGroupCandidates(
		scopeIds: readonly string[],
		confirmedDirectory?: { scopeId: string; directory: string },
	): ReviewGroupCandidate[];
	work(id: string): LocalWork | null;
	works(ids: readonly string[]): ReadonlyMap<string, LocalWork>;
	/** Associated works across saved roots, paged by stable ID for background work. */
	link(workId: string): MetadataLink | null;
	findWork(reference: MetadataLink["reference"]): LocalWork | null;
	index(
		scopeIds: readonly string[],
		query: CatalogQuery,
	): (LocalWork & { reference: MetadataLink["reference"] })[];
	saveWork(work: LocalWork, link: MetadataLink): void;
	episodes(workId: string): LocalEpisode[];
	saveEpisode(episode: LocalEpisode): void;
	associations(sourceId: string): (Association & { episode: LocalEpisode })[];
	versions(
		episodeId: string,
		scopeIds: readonly string[],
	): { review: ReviewRecord; association: Association }[];
	replaceAssociations(sourceId: string, associations: Association[]): void;
	purgeDeletedSources(
		scopeId: string,
		fileIds: readonly string[],
	): {
		associationsRemoved: number;
		reviewsRemoved: number;
		worksRemoved: number;
		releasedSnapshots: { workId: string; snapshotId: string }[];
	};
	decide(
		id: string,
		revision: number,
		decision: ReviewRecord["decision"],
		reason: string | null,
		origin?: NonNullable<ReviewRecord["decisionOrigin"]>,
		acquisition?: ReviewRecord["acquisition"],
	): void;
	operation(
		key: string,
	): { fingerprint: string; result: ConfirmationResult } | null;
	saveOperation(
		key: string,
		fingerprint: string,
		result: ConfirmationResult,
	): void;
	registerSource(identity: SourceIdentity): RegisteredSource;
}
export interface CatalogOptions {
	store: CatalogStore;
	titleDisplayPreference?: () => import("../metadata/public.js").TitleDisplayPreference;
	metadata: CatalogMetadata;
	sources: Pick<
		import("../resources/public.js").ResourceAccessApi,
		| "accessRevision"
		| "getScope"
		| "assertAccessRevision"
		| "hasSnapshot"
		| "resolveSource"
		| "revalidateSource"
	>;
	logger: import("pino").Logger;
}
