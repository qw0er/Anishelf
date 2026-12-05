import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { TranscodeProfilesFileSchema } from "@anishelf/contracts/schemas/transcode-profiles";
import {
	validateEncodingOptions,
	validEncodingOptions,
} from "@anishelf/media-tools/encoding-policy";
import { Check, Errors } from "typebox/value";
import { LineCounter, parseDocument } from "yaml";
import {
	yamlFieldPath,
	yamlLocation,
} from "../../../../platform/yaml-diagnostics.js";
import { DomainError } from "../../../../shared/errors.js";
import { freeze } from "../../../../shared/policy.js";
import type { ProfileCatalogIssue } from "../../../../shared/profile-issue.js";
import {
	builtinTranscodeProfiles,
	type TranscodeProfile,
} from "../domain/transcode-profiles.js";

export const transcodeProfilesFilename = "transcode-profiles.yaml";

export function parseTranscodeProfiles(source: string): TranscodeProfile[] {
	const lineCounter = new LineCounter();
	const document = parseDocument(source, { lineCounter });
	const fail = (message: string): never => {
		throw new DomainError("CONFIG_INVALID", message);
	};
	const diagnostics = [...document.errors, ...document.warnings];
	if (diagnostics.length)
		fail(
			diagnostics
				.slice(0, 20)
				.map((error) => error.message)
				.join("\n"),
		);
	let value: unknown;
	try {
		value = document.toJS({ maxAliasCount: 100 });
	} catch (error) {
		fail(error instanceof Error ? error.message : "Invalid YAML document.");
	}
	const at = (path: (string | number)[]) =>
		yamlLocation(document, lineCounter, path);
	if (
		value &&
		typeof value === "object" &&
		"version" in value &&
		value.version !== 2
	)
		throw new DomainError(
			"CONFIG_INVALID",
			`${at(["version"])}: Only transcode profile version 2 is supported. Migrate the old file using the transcode profiles guide.`,
		);
	if (!Check(TranscodeProfilesFileSchema, value)) {
		const diagnostics = Errors(TranscodeProfilesFileSchema, value).slice(0, 20);
		throw new DomainError(
			"CONFIG_INVALID",
			diagnostics
				.map(
					(error) =>
						`${at(yamlFieldPath(error.instancePath))}: ${error.message}`,
				)
				.join("\n"),
		);
	}
	const ids = new Set<string>();
	for (const [index, profile] of value.profiles.entries()) {
		const path = ["profiles", String(index)];
		const validateOptions = (
			field: "globalOptions" | "inputOptions" | "muxerOptions",
			scope: "global" | "input" | "muxer",
		) => {
			try {
				validateEncodingOptions(profile[field], scope);
			} catch (error) {
				fail(
					`${at([...path, field])}: ${error instanceof Error ? error.message : "Invalid options."}`,
				);
			}
		};
		validateOptions("globalOptions", "global");
		validateOptions("inputOptions", "input");
		validateOptions("muxerOptions", "muxer");
		if (!profile.id.startsWith("custom:") || ids.has(profile.id))
			throw new DomainError(
				"CONFIG_INVALID",
				`${at([...path, "id"])}: Profile ${profile.id} must have a unique custom: ID; built-in profiles cannot be overridden.`,
			);
		if (
			!validEncodingOptions(
				{ ...profile.video, codec: profile.video.codec ?? "" },
				{ ...profile.audio, codec: profile.audio.codec ?? "" },
			)
		)
			throw new DomainError(
				"CONFIG_INVALID",
				`${at(path)}: Unsupported encoder options in ${profile.id}.`,
			);
		ids.add(profile.id);
	}
	return value.profiles.map((profile) => ({
		...profile,
		video: { ...profile.video, codec: profile.video.codec ?? "" },
		audio: { ...profile.audio, codec: profile.audio.codec ?? "" },
	}));
}

/** Startup snapshot. Missing files are normal; invalid custom files fall back to built-ins. */
export async function loadTranscodeProfiles(dataDir: string) {
	const path = join(dataDir, transcodeProfilesFilename);
	let custom: TranscodeProfile[] = [];
	let issue: ProfileCatalogIssue | undefined;
	try {
		custom = parseTranscodeProfiles(await readFile(path, "utf8"));
	} catch (cause) {
		const code = (cause as NodeJS.ErrnoException).code;
		if (code !== "ENOENT") {
			if (!(cause instanceof DomainError) && code === undefined) throw cause;
			issue = {
				file: transcodeProfilesFilename,
				detail: (cause instanceof DomainError
					? cause.message
					: "The file could not be read. Check its permissions."
				).slice(0, 2000),
			};
		}
	}
	return {
		profiles: freeze([...builtinTranscodeProfiles, ...custom]),
		...(issue ? { issue } : {}),
	};
}
