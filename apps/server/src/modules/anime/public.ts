export { MetadataError } from "../metadata/public.js";
export {
	isActiveViewing,
	readTrackingEntry,
} from "../tracking/public.js";

import type { AnimeLibraryApi } from "../../queries/library/public.js";
import type { AnimeCatalogApi } from "../catalog/public.js";
import type { MetadataApi } from "../metadata/public.js";
import type { TrackingApi, TrackingBindingsApi } from "../tracking/public.js";

export type {
	AcquisitionTarget,
	ReleaseAssessmentApi,
} from "../identification/public.js";

import type { ReleaseAssessmentApi } from "../identification/public.js";
import type { SourceIdentity } from "../resources/public.js";

export type {
	AcceptedAcquisitionTarget,
	AcquisitionCommitGuard,
	AcquisitionProvenance,
} from "../catalog/public.js";

import type {
	AcceptedAcquisitionTarget,
	AcquisitionCommitGuard,
	AcquisitionProvenance,
	AcquisitionReview,
} from "../catalog/public.js";
export interface AnimeApi {
	readonly acquisition?: ReleaseAssessmentApi;
	readonly acquisitionList?: {
		snapshot(): {
			accountId: string | null;
			generation: string;
			revision: string | null;
			complete: boolean;
			fresh: boolean;
			refreshAllowed: boolean;
			retryAt: number | null;
			entries: {
				workKey: string;
				title: string;
				status: string;
				progress: number;
			}[];
		};
		refresh(): Promise<
			ReturnType<NonNullable<AnimeApi["acquisitionList"]>["snapshot"]>
		>;
	};
	readonly ingestion?: {
		captureTarget?(
			key: string,
			episode: number,
			signal: AbortSignal,
		): Promise<AcceptedAcquisitionTarget>;
		retainTarget?(target: AcceptedAcquisitionTarget, intentId: string): void;
		releaseTarget?(target: AcceptedAcquisitionTarget, intentId: string): void;
		reviewAcquisition?(
			identity: SourceIdentity,
			target: AcceptedAcquisitionTarget,
		): Promise<AcquisitionReview | null>;
		ingest(
			key: string,
			episode: number,
			identity: SourceIdentity,
			signal: AbortSignal,
			provenance?: AcquisitionProvenance,
			guard?: AcquisitionCommitGuard,
		): Promise<"available" | "review">;
	};
	readonly queries: {
		detail(
			input: { localWorkId: string } | { key: string } | { metadataId: string },
		): Promise<AnimeDetail>;
	};
	readonly library: AnimeLibraryApi;
	readonly tracking: TrackingApi;
	readonly trackingBindings?: TrackingBindingsApi;
	readonly metadata:
		| Pick<
				MetadataApi,
				| "search"
				| "get"
				| "relations"
				| "airing"
				| "snapshot"
				| "artwork"
				| "readArtwork"
				| "cachedArtworkId"
		  >
		| undefined;
	readonly catalog:
		| Pick<
				AnimeCatalogApi,
				| "getLocalWorkDetail"
				| "source"
				| "reviews"
				| "fileReviews"
				| "review"
				| "preview"
				| "confirm"
				| "reject"
				| "remove"
				| "refresh"
		  >
		| undefined;
}

export interface AnimeDetail {
	reference: import("@anishelf/contracts/references").ExternalWorkReference;
	displayTitle: string;
	metadata:
		| import("../metadata/public.js").CachedMetadata<
				import("../metadata/public.js").WorkDetails
		  >
		| null;
	metadataError: import("../metadata/public.js").MetadataFailure | null;
	local: import("../catalog/public.js").LocalWorkDetail | null;
}
