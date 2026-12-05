import { type Static, Type } from "typebox";

export const profileYamlMaxBytes = 1024 * 1024;

const content = Type.String({ maxLength: profileYamlMaxBytes });
const revision = Type.String({ pattern: "^[0-9a-f]{64}$" });

export const ProfileYamlDraftSchema = Type.Object(
	{ content, revision },
	{ additionalProperties: false },
);
export const ProfileYamlFileSchema = Type.Object({
	...ProfileYamlDraftSchema.properties,
	exists: Type.Boolean(),
});
export const ProfileYamlValidateSchema = Type.Object(
	{ content },
	{ additionalProperties: false },
);
export const ProfileYamlResultSchema = Type.Union([
	Type.Object({ status: Type.Literal("invalid"), detail: Type.String() }),
	Type.Object({ status: Type.Literal("valid") }),
	Type.Object({ status: Type.Literal("applied"), revision }),
]);

export type ProfileYamlDraft = Static<typeof ProfileYamlDraftSchema>;
export type ProfileYamlFile = Static<typeof ProfileYamlFileSchema>;
export type ProfileYamlResult = Static<typeof ProfileYamlResultSchema>;
