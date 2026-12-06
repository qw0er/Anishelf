import type { AcquisitionDownloadsApi } from "../../public.js";
import { DownloadTransfers } from "../transfers/application.js";
import { DownloadActivityQueries } from "./activity.js";
import { SubmissionAdmission } from "./admission.js";
import { DownloadCommands } from "./commands.js";
import { type DownloadApplicationOptions, DownloadContext } from "./context.js";
import { DownloadDestinationSettings } from "./destination.js";
import { CompletedDownloadIngestion } from "./import.js";
import { ManualEpisodeDownloads } from "./manual-episode.js";
import { OneOffDownloads } from "./one-off.js";
import { DownloadReconciliation } from "./reconciliation.js";
import { DownloadPlanning } from "./reservations.js";
import { DownloadWorker } from "./worker.js";

/** Assemble Downloads once, with worker controls available to the module owner. */
export function createDownloadsModule(
	options: DownloadApplicationOptions,
	{ closeOwnedTransport }: { closeOwnedTransport?: () => Promise<void> } = {},
) {
	const context = new DownloadContext({
		...options,
		get profiles() {
			return options.profiles;
		},
		onAcceptedTarget: (
			item: import("../domain/model.js").DownloadIntent,
			previous: import("../domain/model.js").DownloadIntent,
		) => {
			if (item.acceptedTarget)
				options.ingestion.retainTarget?.(item.acceptedTarget, item.id);
			if (
				previous.acceptedTarget &&
				previous.acceptedTarget.snapshotId !== item.acceptedTarget?.snapshotId
			)
				options.ingestion.releaseTarget?.(previous.acceptedTarget, item.id);
		},
	});
	const destination = new DownloadDestinationSettings(context);
	const oneOff = new OneOffDownloads(context);
	const manual = new ManualEpisodeDownloads(context);
	const commands = new DownloadCommands(context, destination, oneOff, manual);
	const queries = new DownloadActivityQueries(context, destination, oneOff);
	const worker = new DownloadWorker(
		context,
		new DownloadPlanning(context, destination),
		new DownloadReconciliation(
			context,
			destination,
			new DownloadTransfers(
				context,
				new SubmissionAdmission(context, destination, oneOff),
			),
			new CompletedDownloadIngestion(context),
			oneOff,
		),
		destination,
	);
	const api: AcquisitionDownloadsApi = {
		settings: destination.settings.bind(destination),
		saveDestination: destination.saveDestination.bind(destination),
		validate: destination.validate.bind(destination),
		summary: queries.summary.bind(queries),
		activity: queries.activity.bind(queries),
		retry: (id, revision, commandId, kind) => {
			commands.retry(id, revision, commandId, kind);
			worker.wake();
		},
		requestEpisode: async (input) => {
			const result = await oneOff.accept(input);
			worker.wake();
			return result;
		},
		requestBatch: async (input) => {
			const result = await oneOff.acceptBatch(input);
			worker.wake();
			return result;
		},
		previewManualBatch: manual.previewBatch.bind(manual),
		requestManualBatch: async (input) => {
			const result = await manual.acceptBatch(input);
			worker.wake();
			return result;
		},
		previewManualEpisode: manual.preview.bind(manual),
		requestManualEpisode: async (input) => {
			const result = await manual.accept(input);
			worker.wake();
			return result;
		},
	};
	let closing: Promise<void> | undefined;
	return {
		api,
		runtime: {
			tick: worker.tick.bind(worker),
			start: worker.start.bind(worker),
			close: () => {
				closing ??= worker
					.close(closeOwnedTransport)
					.then(() => manual.close())
					.catch((error: unknown) => {
						closing = undefined;
						options.logger.warn(
							{ event: "acquisition.worker_shutdown_failed" },
							"Could not close the download worker.",
						);
						throw error;
					});
				return closing;
			},
		},
	};
}
