import { chmod, mkdir, readFile, stat } from "node:fs/promises";
import { dirname } from "node:path";
import { replaceStateFile } from "./state-file.js";
import { storageRules } from "./storage.js";

const maximumConfigurationBytes = 64 * 1024;

export async function readPrivateConfiguration<T>(
	path: string,
	validate: (value: unknown) => value is T,
	failure: () => Error,
): Promise<T | null> {
	try {
		if ((await stat(path)).size > maximumConfigurationBytes)
			throw new Error("Invalid configuration.");
		await chmod(dirname(path), storageRules.directoryMode);
		await chmod(path, storageRules.fileMode);
		const value: unknown = JSON.parse(await readFile(path, "utf8"));
		if (!validate(value)) throw new Error("Invalid configuration.");
		return value;
	} catch (error) {
		if (
			error &&
			typeof error === "object" &&
			"code" in error &&
			error.code === "ENOENT"
		)
			return null;
		throw failure();
	}
}

export async function writePrivateConfiguration(
	path: string,
	value: object,
	failure: () => Error,
): Promise<void> {
	try {
		const directory = dirname(path);
		await mkdir(directory, {
			recursive: true,
			mode: storageRules.directoryMode,
		});
		await chmod(directory, storageRules.directoryMode);
		await replaceStateFile(path, JSON.stringify(value));
	} catch {
		throw failure();
	}
}
