import { join } from "node:path";
import { DomainError } from "../../../../shared/errors.js";
import { downloadDefaults as policy } from "../defaults.js";
import type { DownloadActivity } from "../domain/model.js";
import type { DownloadApplicationContext } from "./context.js";
import type { DownloadDestinationSettings } from "./destination.js";
import { canSupplyManualSource } from "./manual-episode.js";
import type { OneOffDownloads } from "./one-off.js";
export class DownloadActivityQueries {
	constructor(
		private readonly context: DownloadApplicationContext,
		private readonly destination: DownloadDestinationSettings,
		private readonly oneOff: OneOffDownloads,
	) {}
	summary(workKey: string) {
		this.context.open();
		const subscription = this.context.options.selection.subscription(workKey);
		const result = this.context.options.store.summary(workKey);
		const planningError = subscription?.enabled
			? (this.context.planningErrors.get(workKey) ?? null)
			: null;
		return {
			...result,
			planningError,
			attention: result.attention + (planningError ? 1 : 0),
		};
	}
	activity(workKey: string, page = 1): DownloadActivity {
		this.context.open();
		if (!Number.isSafeInteger(page) || page < 1 || page > 10000)
			throw new DomainError("INVALID_REQUEST", "Invalid activity page.");
		const subscription = this.context.options.selection.subscription(workKey);
		const result = this.context.options.store.activity(
			workKey,
			page,
			policy.pageSize,
		);
		const directory = this.context.options.store.directory(workKey),
			destination = this.context.options.store.destination();
		return {
			planningError: subscription?.enabled
				? (this.context.planningErrors.get(workKey) ?? null)
				: null,
			authorized: Boolean(
				subscription && this.destination.authorized(subscription),
			),
			destination:
				directory && destination ? join(destination.path, directory) : null,
			items: result.items.map((item) => {
				const selectedFiles = item.transferId
					? this.context.options.store.episodeFileSelection(
							item.id,
							item.transferId,
						)?.files
					: undefined;
				const progress = selectedFiles?.map((file) => file.progress);
				return {
					id: item.id,
					origin: item.origin,
					...(item.oneOff?.batchId ? { batchId: item.oneOff.batchId } : {}),
					...(canSupplyManualSource(item)
						? { canSupplyManualSource: true }
						: {}),
					canRetryAcquisition:
						item.origin === "one-off"
							? this.oneOff.canRetry(item)
							: Boolean(
									subscription &&
										this.destination.authorized(subscription) &&
										item.source,
								),
					revision: item.revision,
					workKey: item.workKey,
					candidateId: item.candidateId,
					episode: item.episode,
					title: item.title,
					state: item.state,
					transfer: item.transfer,
					progress: selectedFiles
						? progress?.length && progress.every((value) => value !== null)
							? Math.min(...progress)
							: null
						: item.progress,
					...(selectedFiles
						? {
								sharedTransfer: Boolean(
									item.transferId &&
										this.context.options.store.sharedFileTransfer(
											item.transferId,
										),
								),
								selectedFiles: selectedFiles.map(
									({ path, role, progress }) => ({ path, role, progress }),
								),
							}
						: {}),
					...(item.associationReview
						? { reviewId: item.associationReview.id }
						: {}),
					ingestion: item.ingestion,
					error: item.error,
					attempts: item.attempts,
					nextAttemptAt: item.nextAttemptAt,
					observedAt: item.observedAt,
					updatedAt: item.updatedAt,
					createdAt: item.createdAt,
				};
			}),
			total: result.total,
			managedCandidateIds: this.context.options.selection
				.candidates(workKey)
				.filter((candidate) => result.candidateIds.includes(candidate.id))
				.map((candidate) => candidate.id),
			attention:
				result.attention +
				(subscription?.enabled && this.context.planningErrors.has(workKey)
					? 1
					: 0),
			active: result.active,
			page,
		};
	}
}
