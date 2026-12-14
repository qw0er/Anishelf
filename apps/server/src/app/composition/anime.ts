import type { Logger } from "pino";
import { createAniListSource } from "../../integrations/anilist/create.js";
import { createBangumiSource } from "../../integrations/bangumi/create.js";

export function createWorkSources(logger: Logger) {
	return [createAniListSource(logger), createBangumiSource(logger)];
}
