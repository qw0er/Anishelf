import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { AcquisitionProfilesFileSchema } from "@anishelf/contracts/acquisition-profiles";
import { Check, Errors } from "typebox/value";
import { isAlias, LineCounter, parseDocument, visit } from "yaml";
import {
	yamlFieldPath,
	yamlLocation,
} from "../../../../platform/yaml-diagnostics.js";
import { DomainError } from "../../../../shared/errors.js";
import { freeze } from "../../../../shared/policy.js";
import type { ProfileCatalogIssue } from "../../../../shared/profile-issue.js";
import {
	type AcquisitionProfile,
	builtinAcquisitionProfiles,
} from "../domain/profiles.js";

export const acquisitionProfilesFilename = "acquisition-profiles.yaml";
export function parseAcquisitionProfiles(source: string): AcquisitionProfile[] {
	const fail = (message: string): never => {
		throw new DomainError(
			"CONFIG_INVALID",
			`${acquisitionProfilesFilename}: ${message}`,
		);
	};
	if (Buffer.byteLength(source) > 1024 * 1024) fail("File exceeds 1 MiB.");
	const lineCounter = new LineCounter();
	const document = parseDocument(source, {
		lineCounter,
		uniqueKeys: true,
		customTags: [],
	});
	if (document.errors.length || document.warnings.length)
		fail(
			[...document.errors, ...document.warnings]
				.slice(0, 20)
				.map((error) => error.message)
				.join("\n"),
		);
	visit(document, (_, node) => {
		if (isAlias(node))
			fail("Aliases are not supported; write each condition explicitly.");
	});
	const value: unknown = document.toJS({ maxAliasCount: 0 });
	const at = (path: (string | number)[]) =>
		yamlLocation(document, lineCounter, path);
	if (!Check(AcquisitionProfilesFileSchema, value)) {
		const errors = Errors(AcquisitionProfilesFileSchema, value).slice(0, 20);
		fail(
			errors
				.map(
					(error) =>
						`${at(yamlFieldPath(error.instancePath))}: ${error.message}`,
				)
				.join("\n"),
		);
	}
	const profiles = (value as { profiles: AcquisitionProfile[] }).profiles;
	const ids = new Set<string>();
	for (const [index, profile] of profiles.entries()) {
		const path = ["profiles", index];
		if (!profile.id.startsWith("custom:") || ids.has(profile.id))
			fail(
				`${at([...path, "id"])}: Profile ${profile.id} must have a unique custom: ID.`,
			);
		ids.add(profile.id);
		const checkSeeders = (
			condition: AcquisitionProfile["requirements"],
			path: (string | number)[],
		) => {
			if (
				condition?.unknownSeeders !== undefined &&
				condition.minSeeders === undefined
			)
				fail(
					`${at([...path, "unknownSeeders"])}: unknownSeeders requires minSeeders.`,
				);
		};
		checkSeeders(profile.requirements, [...path, "requirements"]);
		let previous = 0;
		for (const [levelIndex, level] of profile.levels.entries()) {
			const levelPath = [...path, "levels", levelIndex];
			if (level.acceptAfterMinutes < previous)
				fail(
					`${at([...levelPath, "acceptAfterMinutes"])}: Profile ${profile.id} level wait times must not decrease.`,
				);
			previous = level.acceptAfterMinutes;
			const matchPath = [...levelPath, "match"];
			if ("anyOf" in level.match) {
				for (const [index, condition] of level.match.anyOf.entries())
					checkSeeders(condition, [...matchPath, "anyOf", index]);
			} else {
				checkSeeders(level.match, matchPath);
			}
		}
	}
	return profiles;
}
export async function loadAcquisitionProfiles(dataDir: string) {
	let custom: AcquisitionProfile[] = [];
	let issue: ProfileCatalogIssue | undefined;
	try {
		custom = parseAcquisitionProfiles(
			await readFile(join(dataDir, acquisitionProfilesFilename), "utf8"),
		);
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (code !== "ENOENT") {
			if (!(error instanceof DomainError) && code === undefined) throw error;
			issue = {
				file: acquisitionProfilesFilename,
				detail: (error instanceof Error
					? error.message
					: "The file could not be read. Check its permissions."
				).slice(0, 2000),
			};
		}
	}
	return {
		profiles: freeze([...builtinAcquisitionProfiles, ...custom]),
		...(issue ? { issue } : {}),
	};
}
