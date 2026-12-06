import { FfmpegExecutionAdapter, type MediaTools } from "@anishelf/media-tools";
import {
	type MediaToolPolicy,
	mediaToolPolicy,
} from "@anishelf/media-tools/policy";
import type { Logger } from "pino";
import type { ResourceAccessApi } from "../../../resources/public.js";
import type { MediaInspectionApi } from "../../inspection/public.js";
import { MediaProcessingApplication } from "./application/processing.js";
import { type MediaProcessingPolicy, mediaProcessingPolicy } from "./policy.js";

export function createMediaProcessingModule(options: {
	sources: ResourceAccessApi;
	inspection: MediaInspectionApi;
	tools: MediaTools;
	processingDir: string;
	outputDir: string;
	logger?: Logger;
	toolPolicy?: MediaToolPolicy;
	policy?: MediaProcessingPolicy;
}) {
	const { sources, inspection, tools } = options;
	return new MediaProcessingApplication({
		sources,
		inspection,
		tools,
		executor: new FfmpegExecutionAdapter(
			() => tools.toolStatus("ffmpeg"),
			options.toolPolicy ?? mediaToolPolicy,
			options.logger,
		),
		processingDir: options.processingDir,
		outputDir: options.outputDir,
		policy: options.policy ?? mediaProcessingPolicy,
		...(options.logger ? { logger: options.logger } : {}),
	});
}
