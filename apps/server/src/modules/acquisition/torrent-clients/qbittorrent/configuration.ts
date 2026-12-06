import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { Type } from "typebox";
import { Check } from "typebox/value";
import {
	readPrivateConfiguration,
	writePrivateConfiguration,
} from "../../../../platform/private-configuration-file.js";
import { DomainError } from "../../../../shared/errors.js";
import type { SavedConnection } from "./model.js";

const valueSchema = Type.Object({
	version: Type.Literal(1),
	bundled: Type.Optional(Type.Boolean()),
	generation: Type.String({ minLength: 1, maxLength: 64 }),
	connection: Type.Union([
		Type.Null(),
		Type.Object({
			url: Type.String({ minLength: 1, maxLength: 2048 }),
			username: Type.String({ minLength: 1, maxLength: 256 }),
			password: Type.String({ minLength: 1, maxLength: 4096 }),
		}),
	]),
});

export async function readBundledConnection(
	path: string,
): Promise<SavedConnection | null> {
	try {
		if ((await stat(path)).size > 64 * 1024)
			throw new Error("Invalid bundled connection.");
		const value: unknown = JSON.parse(await readFile(path, "utf8"));
		if (
			!Check(valueSchema, value) ||
			!value.connection ||
			value.bundled !== true
		)
			throw new Error("Invalid bundled connection.");
		return value;
	} catch (error) {
		if (
			error &&
			typeof error === "object" &&
			"code" in error &&
			error.code === "ENOENT"
		)
			return null;
		throw new DomainError(
			"ACQUISITION_UNAVAILABLE",
			"Bundled qBittorrent credentials could not be loaded.",
		);
	}
}

/** Private plaintext credentials, like tracker tokens; never part of settings.json. */
export class QbittorrentConfigurationFile {
	private readonly path: string;
	constructor(dataDir: string) {
		this.path = join(dataDir, "acquisition", "qbittorrent.json");
	}
	read(): Promise<SavedConnection | null> {
		return readPrivateConfiguration(
			this.path,
			(value): value is SavedConnection => Check(valueSchema, value),
			() =>
				new DomainError(
					"ACQUISITION_UNAVAILABLE",
					"qBittorrent configuration could not be read.",
				),
		);
	}
	write(value: SavedConnection): Promise<void> {
		return writePrivateConfiguration(
			this.path,
			value,
			() =>
				new DomainError(
					"ACQUISITION_UNAVAILABLE",
					"qBittorrent configuration could not be saved.",
				),
		);
	}
}
