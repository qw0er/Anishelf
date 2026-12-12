import type { SettingsResponse } from "@anishelf/contracts/http";
import type { PersistentSettings } from "../../public.js";

export function settingsResponse(
	settings: Readonly<PersistentSettings>,
	fallback: string | undefined,
): SettingsResponse {
	const defaultMetadataProvider = settings.defaultMetadataProvider ?? fallback;
	return {
		resourceRoots: settings.resourceRoots,
		titleDisplayPreference: settings.titleDisplayPreference ?? "native",
		...(defaultMetadataProvider === undefined
			? {}
			: { defaultMetadataProvider }),
		...(settings.defaultAcquisitionProfileId === undefined
			? {}
			: { defaultAcquisitionProfileId: settings.defaultAcquisitionProfileId }),
	};
}
