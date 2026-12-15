import type { IdentificationResult } from "@anishelf/anime-identification";
import type { MetadataApi } from "../metadata/public.js";
import type {
	AcceptedAcquisitionTarget,
	AcquisitionCommitGuard,
	AcquisitionProvenance,
	AcquisitionReview,
} from "./domain/acquisition.js";

export type { CatalogMetadata } from "./ports.js";

import type {
	CatalogPreview,
	CatalogQuery,
	Confirmation,
	ConfirmationResult,
	LocalWorkDetail,
	Page,
	PreviewRequest,
	ReviewGroup,
	ReviewItem,
	ReviewPage,
	WorkCard,
} from "./domain/model.js";

export type * from "./domain/model.js";
export interface AnimeCatalogApi {
	associateAcquisition(
		result: IdentificationResult,
		provenance: AcquisitionProvenance,
		signal: AbortSignal,
		guard?: AcquisitionCommitGuard,
	): Promise<"available" | "review">;
	reviewAcquisition(
		identity: import("../resources/public.js").SourceIdentity,
		target: AcceptedAcquisitionTarget,
	): Promise<AcquisitionReview | null>;
	reusableAcquisitions(
		sources: readonly import("../resources/public.js").SourceIdentity[],
	): Promise<IdentificationResult[]>;
	reusableIdentification(
		sources: readonly import("../resources/public.js").SourceIdentity[],
		fingerprint: string,
	): IdentificationResult[] | undefined;

	availableEpisodes(
		reference: import("../metadata/public.js").WorkReference,
	): Promise<{ episodes: number[]; revision: string }>;
	publish(
		results: readonly IdentificationResult[],
		scopeIds: readonly string[],
		signal?: AbortSignal,
		fileIds?: readonly string[],
		identificationFingerprints?: ReadonlyMap<string, string>,
	): Promise<void>;
	list(query?: CatalogQuery): Promise<Page<WorkCard>>;
	index(query?: CatalogQuery): Promise<{
		items: (import("./domain/model.js").LocalWork & {
			reference: import("../metadata/public.js").WorkReference;
			available: boolean;
		})[];
		epoch: number;
	}>;
	cards(ids: readonly string[], epoch: number): Promise<WorkCard[]>;
	getLocalWorkDetail(id: string): Promise<LocalWorkDetail>;
	findLocalWork(
		reference: import("../metadata/public.js").WorkReference,
	): Promise<string | null>;
	artwork(
		id: string,
		kind: "cover" | "banner",
	): Promise<
		Awaited<ReturnType<MetadataApi["readArtwork"]>> & {
			/** Clients pin the artwork URL digest as `?v=` for long caching. */
			version: string | null;
			revalidate: boolean;
		}
	>;
	source(fileId: string): Promise<{
		sourceVersion: string;
		associations: ReviewItem["associations"];
	}>;
	review(id: string): Promise<ReviewItem>;
	fileReviews(fileIds: string[]): Promise<ReviewItem[]>;
	reviews(options?: {
		workId?: string;
		decision?: ReviewItem["decision"];
		page?: number;
		perPage?: number;
		grouped?: boolean;
		includeUnavailable?: boolean;
	}): Promise<ReviewPage>;
	reviewGroup(id: string, page?: number): Promise<ReviewGroup>;
	reviewSummary(): Promise<{ pending: number }>;
	preview(request: PreviewRequest): Promise<CatalogPreview>;
	confirm(request: Confirmation): Promise<ConfirmationResult>;
	reject(id: string, revision: number, reason: string): Promise<ReviewItem>;
	remove(id: string, revision: number, reason: string): Promise<ReviewItem>;
	refresh(id: string, revision: number): Promise<LocalWorkDetail>;
	purgeDeletedFiles(scopeId: string, fileIds: readonly string[]): void;
	close(): void;
}

export type * from "./domain/acquisition.js";
export {
	exactEpisodeTarget,
	isLocalCatalogUnavailable,
} from "./domain/availability.js";
export type { CatalogOptions } from "./ports.js";
