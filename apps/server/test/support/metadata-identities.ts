import type { IdentityReader } from "../../src/modules/identity/public.js";
/** Explicit identity bridge for isolated tests without the Metadata repository. */
export function fixtureIdentities(provider = "fixture"): IdentityReader {
	return {
		referenceForExternal: (reference) => ({ id: reference.id }),
		externalReference: (reference, requested) =>
			requested && requested !== provider
				? null
				: { provider, mediaType: "anime", id: reference.id },
	};
}
