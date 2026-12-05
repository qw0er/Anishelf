import { randomUUID } from "node:crypto";
import { DomainError } from "../../../../shared/errors.js";
import type { DownloadApplicationContext } from "./context.js";
import { conflict } from "./context.js";
import type { DownloadDestinationSettings } from "./destination.js";
import type { ManualEpisodeDownloads } from "./manual-episode.js";
import type { OneOffDownloads } from "./one-off.js";

export class DownloadCommands {
	constructor(
		private readonly context: DownloadApplicationContext,
		private readonly destination: DownloadDestinationSettings,
		private readonly oneOff: OneOffDownloads,
		private readonly manual: ManualEpisodeDownloads,
	) {}
	retry(
		id: string,
		revision: string,
		commandId: string,
		kind: "acquisition" | "import",
	) {
		this.context.open();
		let item = this.context.options.store.intent(id);
		if (!item) conflict();
		const recoveringConnection =
			item.error === "downloader_configuration_changed";
		if (item.lastCommand?.id === commandId) {
			if (item.lastCommand.kind !== kind) conflict();
			return;
		}
		if (
			item.origin === "subscription" &&
			!item.source &&
			kind === "acquisition" &&
			!recoveringConnection
		)
			throw new DomainError(
				"INVALID_REQUEST",
				"Release evidence expired. Manage this download in the downloader interface.",
			);
		if (item.revision !== revision || !commandId || commandId.length > 64)
			conflict();
		if (
			kind === "import" &&
			(item.state !== "bound" || !["failed", "review"].includes(item.ingestion))
		)
			conflict();
		if (
			kind === "import" &&
			item.ingestion === "failed" &&
			item.transferId &&
			this.context.options.store.fileSelection(item.transferId)
		)
			item = { ...item, sourceIdentity: null };
		if (kind === "acquisition") {
			if (
				!["missing", "blocked", "unknown"].includes(item.state) &&
				!(item.state === "pending" && item.error)
			)
				conflict();
			if (item.origin === "one-off") {
				if (item.oneOff?.mode === "manual") {
					this.manual.retry(item, commandId);
					return;
				}
				item = this.oneOff.prepareRetry(item);
			} else {
				const subscription = this.context.options.selection.subscription(
					item.workKey,
				);
				if (
					!subscription?.feedId ||
					!this.destination.authorized(subscription) ||
					item.state === "available" ||
					item.state === "bound"
				)
					conflict();
				const transfer = item.transferId
					? this.context.options.store.fileSelection(item.transferId)
					: null;
				if (transfer && !transfer.pending && !recoveringConnection) {
					this.context.save({
						...item,
						state: "blocked",
						error: "selection_changed",
						nextAttemptAt: 0,
						lastCommand: { id: commandId, kind },
					});
					this.context.options.logger.info(
						{
							event: "acquisition.selection_replan_requested",
							intentId: item.id,
							commandId,
						},
						"Retry requested with the current verified release choices.",
					);
					return;
				}
				if (transfer?.pending && transfer.pending.requestId !== item.id)
					conflict();
				const choice = this.context.options.selection
					.candidates(item.workKey)
					.find(
						(candidate) =>
							candidate.episode === item?.episode &&
							candidate.status === "selected",
					);
				const entry = choice
					? this.context.options.selection.release(
							choice.selection?.source?.feedId ?? subscription.feedId,
							choice.selection?.source?.entryId ?? choice.entryId,
						)
					: null;
				const destination = this.context.options.store.destination();
				if (recoveringConnection && destination)
					item = { ...item, destination };
				if (
					!transfer &&
					choice &&
					!choice.selection?.file &&
					entry?.download &&
					destination &&
					(item.state === "missing" ||
						item.state === "pending" ||
						item.error === "selection_changed" ||
						item.hash.startsWith("unresolved:"))
				) {
					item = {
						...item,
						candidateId: choice.id,
						title: choice.title.slice(0, 1024),
						source: entry.download,
						hash:
							entry.download === item.source
								? item.hash
								: `unresolved:${randomUUID()}`,
						expectedHash: entry.hash,
						destination,
						subscriptionRevision: subscription.revision,
					};
				}
			}
		}
		this.context.options.logger.info(
			{
				event: "acquisition.retry_requested",
				intentId: item.id,
				commandId,
				kind,
			},
			"Acquisition recovery command accepted.",
		);
		// Unknown submissions always reconcile before a retry can add anything.
		this.context.save({
			...item,
			state:
				kind === "import"
					? "bound"
					: item.origin === "one-off"
						? item.state
						: recoveringConnection
							? "unknown"
							: "pending",
			ingestion: kind === "import" ? "pending" : "not-ready",
			error: null,
			nextAttemptAt: 0,
			lastCommand: { id: commandId, kind },
		});
	}
}
