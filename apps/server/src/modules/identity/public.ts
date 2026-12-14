import type { ExternalWorkReference } from "@anishelf/contracts/references";
import type { ReferenceRegistry } from "./application/registry.js";
import type { WorkCorrespondenceService } from "./application/work-correspondence.js";
import type { WorkReference } from "./domain/model.js";
import type {
	CorrespondenceSource,
	OfflineCorrespondenceLookup,
} from "./ports.js";
/** One source entry per project identity. */
export interface IdentityReader {
	referenceForExternal(reference: ExternalWorkReference): WorkReference;
	externalReference(
		reference: WorkReference,
		provider?: string,
	): ExternalWorkReference | null;
}

export type { ReferenceRegistry } from "./application/registry.js";
export type {
	CorrespondenceVerificationOptions,
	VerifiedCorrespondence,
	WorkCorrespondenceService,
} from "./application/work-correspondence.js";
export type { IdMappingEdge } from "./domain/mapping.js";
export type {
	OfflineCorrespondenceLookup,
	ReferenceStore,
} from "./ports.js";
export interface ProjectLookup {
	projectId(reference: ExternalWorkReference): string | null;
	projectIds(
		rows: readonly { provider: string; providerId: string }[],
	): ReadonlyMap<string, string>;
}

export type BindIdentity = (
	source: CorrespondenceSource & {
		resolveReference(value: string, provider?: string): ExternalWorkReference;
	},
	offlineMappings?: OfflineCorrespondenceLookup,
) => {
	identities: ReferenceRegistry;
	correspondence: WorkCorrespondenceService;
};
export type OfflineCandidates = {
	lookup(
		source: { provider: string; id: string },
		targetProvider: string,
	): import("./domain/mapping.js").OfflineMappingResult;
	close(): Promise<void>;
};
export type {
	MetadataTitle as IdentityTitle,
	WorkReference,
} from "./domain/model.js";
export interface PeerEvidence {
	cachedPeer(
		reference: ExternalWorkReference,
		targetProvider: string,
	): ExternalWorkReference | null;
	verifyPeer(
		reference: ExternalWorkReference,
		targetProvider: string,
		options?: {
			signal?: AbortSignal | undefined;
			timeoutMs?: number | undefined;
		},
	): Promise<ExternalWorkReference | null>;
}
