import { Type } from "typebox";

const list = <T extends Parameters<typeof Type.Array>[0]>(schema: T) =>
	Type.Optional(
		Type.Array(schema, { minItems: 1, maxItems: 64, uniqueItems: true }),
	);
const word = Type.String({ minLength: 1, maxLength: 240, pattern: "\\S" });
const enumeration = <const T extends string[]>(values: T) => Type.Enum(values);
const AcquisitionProfileIdSchema = Type.String({
	pattern: "^(builtin|custom):[a-z][a-z0-9-]{0,63}$",
});
const ReleaseConditionsSchema = Type.Object(
	{
		subtitleLanguages: list(
			enumeration(["zh-Hans", "zh-Hant", "en", "ja", "ko"]),
		),
		subtitleFormats: list(enumeration(["hard", "soft", "external"])),
		resolutions: list(Type.Integer({ minimum: 1, maximum: 8640 })),
		videoCodecs: list(
			enumeration(["avc", "hevc", "av1", "vp9", "mpeg2", "mpeg4"]),
		),
		sources: list(enumeration(["web", "bluray", "hdtv", "dvd"])),
		releaseGroups: list(word),
		excludeReleaseGroups: list(word),
		includeKeywords: list(word),
		excludeKeywords: list(word),
		minSeeders: Type.Optional(
			Type.Integer({ minimum: 0, maximum: 2147483647 }),
		),
		unknownSeeders: Type.Optional(enumeration(["allow", "reject"])),
	},
	{ additionalProperties: false },
);
const AcquisitionProfileSchema = Type.Object(
	{
		id: AcquisitionProfileIdSchema,
		name: word,
		description: Type.Optional(word),
		requirements: Type.Optional(ReleaseConditionsSchema),
		preferMoreSeeders: Type.Optional(Type.Boolean()),
		levels: Type.Array(
			Type.Object(
				{
					name: word,
					match: Type.Union([
						ReleaseConditionsSchema,
						Type.Object(
							{
								anyOf: Type.Array(ReleaseConditionsSchema, {
									minItems: 1,
									maxItems: 32,
								}),
							},
							{ additionalProperties: false },
						),
					]),
					acceptAfterMinutes: Type.Integer({ minimum: 0, maximum: 10080 }),
				},
				{ additionalProperties: false },
			),
			{ minItems: 1, maxItems: 32 },
		),
	},
	{ additionalProperties: false },
);
export const AcquisitionProfilesFileSchema = Type.Object(
	{
		version: Type.Literal(1),
		profiles: Type.Array(AcquisitionProfileSchema, { maxItems: 100 }),
	},
	{ additionalProperties: false },
);
