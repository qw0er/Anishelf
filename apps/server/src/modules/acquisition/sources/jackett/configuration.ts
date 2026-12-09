import { randomUUID } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { Type } from "typebox";
import { Check } from "typebox/value";
import {
	readPrivateConfiguration,
	writePrivateConfiguration,
} from "../../../../platform/private-configuration-file.js";
import { DomainError } from "../../../../shared/errors.js";
import type { JackettBootstrapState, JackettConfiguration } from "./model.js";

const bootstrapStateSchema = Type.Object({
	version: Type.Literal(1),
	instance: Type.Union([Type.String(), Type.Null()]),
	phase: Type.Union([
		Type.Literal("pending"),
		Type.Literal("attempted"),
		Type.Literal("complete"),
		Type.Literal("manual"),
	]),
});

const jackettConfigurationSchema = Type.Object({
	version: Type.Literal(1),
	generation: Type.String({ minLength: 1, maxLength: 64 }),
	configured: Type.Optional(Type.Boolean()),
	bootstrap: Type.Optional(bootstrapStateSchema),
	connection: Type.Union([
		Type.Null(),
		Type.Object({
			url: Type.String({ minLength: 1, maxLength: 2048 }),
			apiKey: Type.Union([
				Type.Null(),
				Type.String({ minLength: 1, maxLength: 4096 }),
			]),
			origin: Type.Union([Type.Literal("bundled"), Type.Literal("external")]),
			indexers: Type.Array(Type.String({ minLength: 1, maxLength: 80 }), {
				maxItems: 32,
			}),
		}),
	]),
});

function isMissing(error: unknown): boolean {
	return (
		Boolean(error) &&
		typeof error === "object" &&
		"code" in (error as Record<string, unknown>) &&
		(error as { code?: unknown }).code === "ENOENT"
	);
}

/** Private plaintext credentials and bootstrap state; never part of settings.json. */
export class JackettConfigurationFile {
	private readonly path: string;
	private readonly legacyBootstrapPath: string;
	constructor(dataDir: string) {
		this.path = join(dataDir, "acquisition", "jackett.json");
		this.legacyBootstrapPath = join(
			dataDir,
			"acquisition",
			"jackett-bootstrap.json",
		);
	}
	read(): Promise<JackettConfiguration | null> {
		return readPrivateConfiguration(
			this.path,
			(value): value is JackettConfiguration =>
				Check(jackettConfigurationSchema, value),
			() =>
				new DomainError(
					"ACQUISITION_UNAVAILABLE",
					"Jackett configuration could not be read.",
				),
		);
	}
	async write(value: JackettConfiguration): Promise<void> {
		let merged = value;
		if (value.bootstrap === undefined) {
			const existing = await this.read().catch(() => null);
			if (existing?.bootstrap)
				merged = { ...value, bootstrap: existing.bootstrap };
		}
		await writePrivateConfiguration(
			this.path,
			merged,
			() =>
				new DomainError(
					"ACQUISITION_UNAVAILABLE",
					"Jackett configuration could not be saved.",
				),
		);
	}
	async readBootstrap(): Promise<JackettBootstrapState | null> {
		const existing = await this.read().catch((error) => {
			if (isMissing(error)) return null;
			throw error;
		});
		if (existing?.bootstrap) return existing.bootstrap;
		try {
			const legacy: unknown = JSON.parse(
				await readFile(this.legacyBootstrapPath, "utf8"),
			);
			// LEGACY_COMPAT(jackett-waiting-phase): Legacy "waiting" absence observations are not first-run authorization.
			if (
				legacy &&
				typeof legacy === "object" &&
				"phase" in legacy &&
				legacy.phase === "waiting"
			) {
				await rm(this.legacyBootstrapPath, { force: true }).catch(() => {});
				return null;
			}
			if (!Check(bootstrapStateSchema, legacy))
				throw new Error("Invalid bootstrap state");
			await this.writeBootstrap(legacy);
			await rm(this.legacyBootstrapPath, { force: true }).catch(() => {});
			return legacy;
		} catch (error) {
			if (isMissing(error)) return null;
			throw error;
		}
	}
	async writeBootstrap(state: JackettBootstrapState): Promise<void> {
		const existing = await this.read().catch(() => null);
		const next: JackettConfiguration = existing
			? { ...existing, bootstrap: state }
			: {
					version: 1,
					generation: randomUUID(),
					configured: false,
					bootstrap: state,
					connection: null,
				};
		await writePrivateConfiguration(
			this.path,
			next,
			() =>
				new DomainError(
					"ACQUISITION_UNAVAILABLE",
					"Jackett configuration could not be saved.",
				),
		);
		await rm(this.legacyBootstrapPath, { force: true }).catch(() => {});
	}
}
