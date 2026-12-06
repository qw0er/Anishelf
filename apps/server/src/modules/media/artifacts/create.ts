import type { Logger } from "pino";
import { PreparationArtifacts } from "./application.js";
import { PreparedMediaFiles } from "./files.js";
import type {
	PreparationArtifacts as ArtifactApi,
	ArtifactContext,
	PreparedMediaFiles as FileApi,
} from "./public.js";
export function createArtifactFiles(
	directory: string,
	logger: Logger,
	legacyDirectory?: string,
): FileApi {
	return new PreparedMediaFiles(directory, logger, legacyDirectory);
}
export function createArtifacts(context: ArtifactContext): ArtifactApi {
	return new PreparationArtifacts(context);
}
