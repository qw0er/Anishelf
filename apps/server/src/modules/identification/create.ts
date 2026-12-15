import { AnitomyIdentificationParser } from "@anishelf/anime-identification";
import { IdentificationApplication } from "./application/identification.js";
import type { IdentificationMetadata } from "./public.js";
import { AnimeReleaseAssessment } from "./release-assessment/application.js";

export function createIdentificationApplication(
	metadata?: IdentificationMetadata,
): IdentificationApplication {
	return new IdentificationApplication({
		parser: new AnitomyIdentificationParser(),
		...(metadata ? { metadata } : {}),
	});
}

export function createReleaseAssessment(
	metadata: Pick<import("../metadata/public.js").MetadataApi, "get">,
	availability: import("./ports.js").ReleaseAvailability | undefined,
	identities: import("../identity/public.js").IdentityReader,
	logger: import("pino").Logger,
) {
	return new AnimeReleaseAssessment(
		new AnitomyIdentificationParser(),
		metadata,
		availability,
		identities,
		logger,
	);
}
