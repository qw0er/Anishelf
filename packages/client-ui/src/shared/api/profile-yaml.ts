import type {
	ProfileYamlDraft,
	ProfileYamlFile,
	ProfileYamlResult,
} from "@anishelf/contracts/schemas/profile-yaml";
import { type RequestOptions, request } from "./client.js";

const paths = {
	acquisition: "/api/acquisition/profiles/yaml",
	transcode: "/api/transcode-profiles/yaml",
};

export type ProfileYamlKind = keyof typeof paths;

export function getProfileYaml(
	kind: ProfileYamlKind,
	options?: RequestOptions,
): Promise<ProfileYamlFile> {
	return request(paths[kind], "GET", options);
}

export function validateProfileYaml(
	kind: ProfileYamlKind,
	content: string,
): Promise<ProfileYamlResult> {
	return request(`${paths[kind]}/validate`, "POST", {}, { content });
}

export function applyProfileYaml(
	kind: ProfileYamlKind,
	draft: ProfileYamlDraft,
): Promise<ProfileYamlResult> {
	return request(paths[kind], "PUT", {}, draft);
}
