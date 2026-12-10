import type { AcquisitionProfilesFileSchema } from "@anishelf/contracts/acquisition-profiles";
import type { Static } from "typebox";
import { fingerprint } from "../../../../shared/fingerprint.js";
import type { DeepReadonly } from "../../../../shared/policy.js";

export type AcquisitionProfile = DeepReadonly<
	Static<typeof AcquisitionProfilesFileSchema>["profiles"][number]
>;
export type ReleaseConditions = NonNullable<AcquisitionProfile["requirements"]>;
export const defaultAcquisitionProfileId = "builtin:general";
const resolutions = [1080, 2160];
export const builtinAcquisitionProfiles: [
	AcquisitionProfile,
	AcquisitionProfile,
	AcquisitionProfile,
	AcquisitionProfile,
] = [
	{
		id: defaultAcquisitionProfileId,
		name: "General",
		description:
			"Wait 60 minutes for 1080p / 2160p in any codec or subtitle language; accept 720p after 120 minutes.",
		levels: [
			{ name: "1080p / 2160p", match: { resolutions }, acceptAfterMinutes: 60 },
			{ name: "720p", match: { resolutions: [720] }, acceptAfterMinutes: 120 },
		],
	},
	{
		id: "builtin:efficient",
		name: "Efficient codecs preferred",
		description:
			"Wait 240 minutes for HEVC / AV1 at 1080p / 2160p; accept other codecs after 480 minutes and 720p after 720 minutes.",
		levels: [
			{
				name: "HEVC / AV1",
				match: { resolutions, videoCodecs: ["hevc", "av1"] },
				acceptAfterMinutes: 240,
			},
			{
				name: "Other or unknown codecs",
				match: { resolutions },
				acceptAfterMinutes: 480,
			},
			{ name: "720p", match: { resolutions: [720] }, acceptAfterMinutes: 720 },
		],
	},
	{
		id: "builtin:chinese",
		name: "Chinese subtitles",
		description:
			"Require declared Simplified or Traditional Chinese subtitles; wait 60 minutes for 1080p / 2160p, or 120 minutes for 720p.",
		requirements: { subtitleLanguages: ["zh-Hans", "zh-Hant"] },
		levels: [
			{
				name: "Chinese 1080p / 2160p",
				match: { resolutions },
				acceptAfterMinutes: 60,
			},
			{
				name: "Chinese 720p",
				match: { resolutions: [720] },
				acceptAfterMinutes: 120,
			},
		],
	},
	{
		id: "builtin:compatible",
		name: "Compatible codecs preferred",
		description:
			"Wait 60 minutes for H.264 / VP9 at 1080p / 2160p; accept other codecs and 720p after 120 minutes.",
		levels: [
			{
				name: "H.264 / VP9",
				match: { resolutions, videoCodecs: ["avc", "vp9"] },
				acceptAfterMinutes: 60,
			},
			{
				name: "Other or unknown codecs",
				match: { resolutions },
				acceptAfterMinutes: 120,
			},
			{ name: "720p", match: { resolutions: [720] }, acceptAfterMinutes: 120 },
		],
	},
];
export function acquisitionProfileFingerprint(profile: AcquisitionProfile) {
	const { name: _name, description: _description, ...policy } = profile;
	return fingerprint(policy);
}
