import type { IdentificationResult } from "@anishelf/anime-identification";
import type { SourceIdentity } from "../resources/public.js";

export type { IdentificationMetadata } from "./ports.js";

/** Callers supply confined, validated identities and own scheduling/persistence. */
export interface IdentificationApi {
	readonly version: string;
	identify(
		sources: readonly SourceIdentity[],
		signal?: AbortSignal,
		options?: { refreshMetadata?: boolean },
	): Promise<IdentificationResult[]>;
}

export { identificationWorkflowDefaults } from "./defaults.js";
export {
	identificationFingerprint,
	sourcesNeedingIdentification,
} from "./domain/evidence.js";
export type { ReleaseAvailability } from "./ports.js";
export type {
	AcquisitionTarget,
	ReleaseAssessmentApi,
	ReleaseAttributes,
} from "./release-assessment/public.js";
