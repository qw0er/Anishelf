import { join } from "node:path";
import { Type } from "typebox";
import { Check } from "typebox/value";
import {
	readPrivateConfiguration,
	writePrivateConfiguration,
} from "../../../../platform/private-configuration-file.js";
import { DomainError } from "../../../../shared/errors.js";
import type { JackettConfiguration } from "./model.js";

const jackettConfigurationSchema = Type.Object({
	version: Type.Literal(1),
	generation: Type.String({ minLength: 1, maxLength: 64 }),
	connection: Type.Union([
		Type.Null(),
		Type.Object({
			url: Type.String({ minLength: 1, maxLength: 2048 }),
			managementUrl: Type.Optional(
				Type.Union([Type.String({ maxLength: 2048 }), Type.Null()]),
			),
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

/** Private plaintext credentials, like tracker tokens; never part of settings.json. */
export class JackettConfigurationFile {
	private readonly path: string;
	constructor(dataDir: string) {
		this.path = join(dataDir, "acquisition", "jackett.json");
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
	write(value: JackettConfiguration): Promise<void> {
		return writePrivateConfiguration(
			this.path,
			value,
			() =>
				new DomainError(
					"ACQUISITION_UNAVAILABLE",
					"Jackett configuration could not be saved.",
				),
		);
	}
}
