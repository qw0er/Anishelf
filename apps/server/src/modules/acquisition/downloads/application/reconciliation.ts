import { DomainError } from "../../../../shared/errors.js";
import { TorrentError } from "../../torrent-clients/public.js";
import { DownloadError, type DownloadIntent } from "../public.js";
import type { DownloadTransfers } from "../transfers/application.js";
import type { DownloadApplicationContext } from "./context.js";
import { DownloadExecution } from "./context.js";
import type { DownloadDestinationSettings } from "./destination.js";
import type { CompletedDownloadIngestion } from "./import.js";
import type { OneOffDownloads } from "./one-off.js";
export class DownloadReconciliation {
	constructor(
		private readonly context: DownloadApplicationContext,
		private readonly destination: DownloadDestinationSettings,
		private readonly downloads: DownloadTransfers,
		private readonly importer: CompletedDownloadIngestion,
		private readonly oneOff: OneOffDownloads,
	) {}
	private isSelective(item: DownloadIntent) {
		return (
			item.transferId &&
			this.context.options.store.fileSelection(item.transferId)
		);
	}
	async run(item: DownloadIntent) {
		let execution = new DownloadExecution(this.context, item);
		if (item.state === "discovering") {
			if (item.oneOff?.mode !== "manual" && item.oneOff?.batchId) {
				await this.oneOff.discoverBatch(item, item.oneOff.batchId);
				const current = this.context.options.store.intent(item.id);
				if (current?.state !== "pending") return;
				item = current;
				execution = new DownloadExecution(this.context, item);
			} else {
				await this.oneOff.discover(execution);
				item = execution.current;
			}
		}
		if (
			item.state === "pending" &&
			item.origin === "one-off" &&
			!this.isSelective(item) &&
			!this.oneOff.authorized(item)
		) {
			execution.save({
				...item,
				state: "blocked",
				error: "acquisition_configuration_changed",
			});
			return;
		}
		if (
			item.state === "pending" &&
			item.origin === "subscription" &&
			!this.isSelective(item)
		) {
			const subscription = this.context.options.selection.subscription(
				item.workKey,
			);
			if (!subscription || !this.destination.authorized(subscription)) return;
		}
		if (
			item.nextAttemptAt > this.context.now() ||
			["discovering", "missing", "blocked"].includes(item.state)
		)
			return;
		try {
			if (await this.importer.reconcileReview(execution)) return;
			const completed = await this.downloads.run(execution);
			if (completed) await this.importer.run(execution, completed);
		} catch (error) {
			if (this.context.signal.aborted) return;
			const current = this.context.options.store.intent(item.id);
			if (!current || current.revision !== execution.current.revision) return;
			if (
				current.origin === "one-off" &&
				current.state === "pending" &&
				!this.isSelective(current) &&
				!this.oneOff.authorized(current)
			) {
				execution.save({
					...current,
					state: "blocked",
					error: "acquisition_configuration_changed",
				});
				return;
			}
			const retryableAssociation =
				error instanceof DomainError && error.code === "CATALOG_CONFLICT";
			const rejectedSubmission =
				current.state === "submitting" &&
				error instanceof TorrentError &&
				error.code === "rejected" &&
				error.outcome === "rejected";
			const code = retryableAssociation
				? "association_conflict_retry"
				: error instanceof DownloadError
					? error.code
					: error instanceof TorrentError
						? `downloader_${error.code}`
						: "verification_unavailable";
			execution.save({
				...current,
				state: rejectedSubmission
					? "blocked"
					: current.state === "submitting"
						? error instanceof TorrentError &&
							error.outcome !== "unknown" &&
							error.outcome !== "read"
							? "pending"
							: "unknown"
						: current.state === "available"
							? "bound"
							: current.state,
				ingestion:
					current.ingestion === "validating" ||
					current.ingestion === "available"
						? retryableAssociation
							? "pending"
							: "failed"
						: current.ingestion,
				error: code,
				attempts: current.attempts + 1,
				nextAttemptAt:
					this.context.now() + this.context.delay(current.attempts + 1),
			});
		}
	}
}
