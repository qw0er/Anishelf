import {
	type ProfileYamlDraft,
	ProfileYamlDraftSchema,
	type ProfileYamlFile,
	ProfileYamlFileSchema,
	type ProfileYamlResult,
	ProfileYamlResultSchema,
	ProfileYamlValidateSchema,
	profileYamlMaxBytes,
} from "@anishelf/contracts/schemas/profile-yaml";
import type { Logger } from "pino";
import type { HttpInstance } from "./instance.js";

export interface ProfileYamlOperations {
	read(): Promise<ProfileYamlFile>;
	validate(content: string): ProfileYamlResult;
	apply(draft: ProfileYamlDraft, logger: Logger): Promise<ProfileYamlResult>;
}

export function registerProfileYamlRoutes(
	app: HttpInstance,
	path: string,
	editor: ProfileYamlOperations,
) {
	// JSON can encode each byte of YAML as a six-character escape.
	const bodyLimit = 6 * profileYamlMaxBytes + 512;
	const response = { 200: ProfileYamlResultSchema };
	app.get(path, { schema: { response: { 200: ProfileYamlFileSchema } } }, () =>
		editor.read(),
	);
	app.post(
		`${path}/validate`,
		{ bodyLimit, schema: { body: ProfileYamlValidateSchema, response } },
		async ({ body }) => editor.validate(body.content),
	);
	app.put(
		path,
		{ bodyLimit, schema: { body: ProfileYamlDraftSchema, response } },
		({ body, log }) => editor.apply(body, log),
	);
}
