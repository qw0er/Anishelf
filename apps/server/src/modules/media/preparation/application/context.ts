import type { MediaExecutionProgress, MediaInfo } from "@anishelf/media-tools";
import type { Logger } from "pino";
import { DomainError } from "../../../../shared/errors.js";
import type { DeepReadonly } from "../../../../shared/policy.js";
import type { ResourceAccessApi } from "../../../resources/public.js";
import type { TranscodeProfile } from "../../../system/public.js";
import type { PreparedMediaFiles } from "../../artifacts/public.js";
import type { PreparationTask } from "../domain/model.js";
import type { MediaProcessingApi } from "../execution/public.js";
import type { PreparationPolicy } from "../policy.js";
import type { PreparationStore } from "../ports.js";
import { preparationFailure } from "./failures.js";

/** Per-application dependencies and shutdown guard; no shared global registry. */
export class PreparationContext {
	closed = false;
	readonly liveProgress = new Map<string, MediaExecutionProgress>();
	failure = preparationFailure;
	constructor(
		readonly repository: PreparationStore,
		readonly sources: ResourceAccessApi,
		readonly processing: MediaProcessingApi,
		readonly files: PreparedMediaFiles,
		private readonly profileSource:
			| DeepReadonly<TranscodeProfile[]>
			| (() => DeepReadonly<TranscodeProfile[]>),
		readonly policy: DeepReadonly<PreparationPolicy>,
		readonly logger: Logger,
		readonly probe: (path: string) => Promise<MediaInfo>,
	) {}
	assertOpen(): void {
		if (this.closed)
			throw new DomainError(
				"PREPARATION_UNAVAILABLE",
				"Preparation is closed.",
			);
	}
	required(id: string): PreparationTask {
		const task = this.repository.get(id);
		if (!task)
			throw new DomainError(
				"RESOURCE_NOT_FOUND",
				"Preparation task not found.",
			);
		return this.withLiveProgress(task);
	}
	withLiveProgress(task: PreparationTask): PreparationTask {
		const progress = this.liveProgress.get(task.id);
		if (!progress || task.state.status !== "processing") return task;
		return { ...task, state: { ...task.state, progress: { ...progress } } };
	}
	get profiles(): DeepReadonly<TranscodeProfile[]> {
		return typeof this.profileSource === "function"
			? this.profileSource()
			: this.profileSource;
	}
	async source(task: PreparationTask) {
		const expected = task.spec.source;
		const source = await this.sources.resolveSource(
			expected.fileId,
			expected.sourceVersion,
		);
		if (
			source.identity.scopeId !== expected.scopeId ||
			source.identity.relativePath !== expected.relativePath
		)
			throw new DomainError(
				"PLAYBACK_CONFLICT",
				"The preparation source changed.",
			);
		return source;
	}
}
