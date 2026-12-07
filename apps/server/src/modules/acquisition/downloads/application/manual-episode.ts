import { randomUUID } from "node:crypto";
import { posix } from "node:path";
import type {
	EpisodeBatchResult,
	ManualBatchDownloadInput,
	ManualBatchPreviewInput,
	ManualBatchPreviewResult,
	ManualEpisodeDownloadInput,
	ManualEpisodePreviewInput,
	ManualEpisodePreviewResult,
} from "@anishelf/contracts/http";
import { abortable } from "../../../../shared/abortable.js";
import { DomainError } from "../../../../shared/errors.js";
import { fingerprint } from "../../../../shared/fingerprint.js";
import { getVideoMimeType } from "../../../resources/public.js";
import { validateManifest } from "../../manifest-preview.js";
import type { DownloadContent } from "../../sources/public.js";
import {
	TorrentError,
	type TorrentManifest,
} from "../../torrent-clients/public.js";
import { downloadDefaults } from "../defaults.js";
import {
	DownloadError,
	type DownloadIntent,
	type FileSelectionReservation,
} from "../domain/model.js";
import { workDirectory } from "../domain/paths.js";
import { inspectTorrentContent } from "../infrastructure/torrent.js";
import {
	conflict,
	type DownloadApplicationContext,
	type DownloadApplicationOptions,
} from "./context.js";
import {
	type ManualVideo,
	mapManualPreview,
} from "./manual-preview-mapping.js";

const previewTtlMs = 5 * 60_000;
const maximumPreviews = 32;
const maximumPreviewBytes = 32 * 1024 * 1024;
type ManualTarget = {
	workKey: string;
	episodes: number[];
	task?: ManualEpisodePreviewInput["task"];
};
type ManualDownloadContext = Pick<
	DownloadApplicationContext,
	"now" | "planSelection" | "save" | "signal" | "tracked"
> & {
	options: Pick<
		DownloadApplicationOptions,
		"anime" | "connectionGeneration" | "logger" | "withClient"
	> & {
		ingestion: Pick<DownloadApplicationOptions["ingestion"], "retainTarget">;
		store: Pick<
			DownloadApplicationOptions["store"],
			| "destination"
			| "directory"
			| "episodeCommand"
			| "episodeCommandFingerprint"
			| "episodeIntent"
			| "fileSelection"
			| "intent"
			| "manualEpisodePlan"
			| "planFileSelection"
			| "reserve"
			| "reservedEpisode"
			| "saveDirectory"
			| "saveEpisodeCommand"
			| "saveIntent"
			| "saveManualEpisode"
			| "transaction"
		>;
	};
};

interface SavedPreview {
	target: ManualTarget;
	referenceId: string;
	destinationRevision: string;
	source: DownloadContent;
	manifest: TorrentManifest;
	videos: ManualVideo[];
	subtitles: ReadonlyMap<number, readonly number[]>;
	expiresAt: number;
}

function sourceContent(
	source: ManualEpisodePreviewInput["source"],
): DownloadContent {
	if (source.kind === "magnet") {
		const uri = source.uri.trim();
		if (
			!/^magnet:\?/iu.test(uri) ||
			[...uri].some((character) => character.charCodeAt(0) < 32) ||
			uri.length > 8192
		)
			throw new DownloadError("invalid_manual_source");
		return { kind: "magnet", uri };
	}
	const bytes = Buffer.from(source.base64, "base64");
	if (bytes.byteLength > downloadDefaults.maximumTorrentBytes)
		throw new DownloadError("torrent_too_large");
	if (!bytes.length || bytes.toString("base64") !== source.base64)
		throw new DownloadError("invalid_manual_source");
	return { kind: "bytes", bytes };
}

function sourceSize(source: DownloadContent) {
	return source.kind === "bytes"
		? source.bytes.byteLength
		: Buffer.byteLength(source.uri);
}

export function canSupplyManualSource(item: DownloadIntent) {
	return (
		item.origin === "one-off" &&
		item.oneOff?.mode !== "manual" &&
		item.state === "blocked" &&
		!item.transferId &&
		!item.source &&
		!item.attempts &&
		[
			"no_eligible_release",
			"discovery_unavailable",
			"metadata_timeout",
			"metadata_unsupported",
			"torrent_unavailable",
			"source_changed",
			"torrent_identity_conflict",
			"invalid_file_path",
			"external_task_conflict",
		].includes(item.error ?? "")
	);
}

export class ManualEpisodeDownloads {
	private readonly previews = new Map<string, SavedPreview>();
	private inspecting = 0;
	constructor(private readonly context: ManualDownloadContext) {}

	async preview(
		input: ManualEpisodePreviewInput,
		signal?: AbortSignal,
	): Promise<ManualEpisodePreviewResult> {
		const result = await this.previewScope(
			{
				workKey: input.workKey,
				episodes: [input.episode],
				...(input.task ? { task: input.task } : {}),
			},
			input.source,
			signal,
		);
		if (result.code !== null) return result;
		return {
			code: null,
			previewId: result.previewId,
			expiresAt: result.expiresAt,
			workTitle: result.workTitle,
			episode: input.episode,
			videos: result.videos,
		};
	}

	async previewBatch(
		input: ManualBatchPreviewInput,
		signal?: AbortSignal,
	): Promise<ManualBatchPreviewResult> {
		const result = await this.previewScope(
			{ workKey: input.workKey, episodes: input.episodes },
			input.source,
			signal,
		);
		if (result.code !== null) return result;
		return {
			code: null,
			previewId: result.previewId,
			episodes: result.episodes,
			videos: result.videos,
		};
	}

	private previewScope(
		scope: ManualTarget,
		inputSource: ManualEpisodePreviewInput["source"],
		signal?: AbortSignal,
	): Promise<
		| { code: string }
		| {
				code: null;
				previewId: string;
				expiresAt: number;
				workTitle: string;
				episodes: number[];
				videos: ManualVideo[];
		  }
	> {
		return this.context.tracked(async () => {
			if (this.inspecting >= downloadDefaults.maximumConcurrent)
				return { code: "metadata_busy" };
			this.inspecting++;
			const started = performance.now();
			const setupDeadline = AbortSignal.timeout(30_000);
			const lifetime = AbortSignal.any([
				this.context.signal,
				...(signal ? [signal] : []),
			]);
			try {
				const source = sourceContent(inputSource);
				const destination = this.destination();
				if (!destination)
					throw new DownloadError("manual_destination_required");
				const { workKey } = scope;
				this.failedTask(scope);
				const setup = AbortSignal.any([lifetime, setupDeadline]);
				const target = await abortable(this.target(scope, setup), setup);
				const torrent = await inspectTorrentContent(source, null);
				const manifest = await abortable(
					this.context.options.withClient(
						destination.connectionGeneration,
						async (client) => {
							if (
								!client.inspectMetadata ||
								!client.enableFiles ||
								!(await abortable(client.probe(setup), setup)).selectiveFiles
							)
								throw new DownloadError("metadata_unsupported");
							setup.throwIfAborted();
							const result = await client.inspectMetadata(
								{ source: torrent.source, expectedHash: torrent.hash },
								lifetime,
							);
							if (result?.indexSource !== "client")
								throw new DownloadError("metadata_unsupported");
							if (result.files.some((file, index) => file.index !== index))
								throw new DownloadError("invalid_torrent_manifest");
							return validateManifest(result, torrent.hash);
						},
					),
					lifetime,
				);
				lifetime.throwIfAborted();
				if (this.destination()?.revision !== destination.revision) conflict();
				const videoFiles = manifest.files.filter(({ path }) =>
					getVideoMimeType(path),
				);
				if (!videoFiles.length) throw new DownloadError("manual_no_video");
				const episodes = scope.episodes.filter(
					(episode) =>
						!target.availableEpisodes.includes(episode) &&
						!this.context.options.store.reservedEpisode(workKey, episode),
				);
				if (!episodes.length) conflict();
				const { videos, subtitles } = mapManualPreview({
					manifest,
					videoFiles,
					episodes,
					target,
					assessment: this.context.options.anime,
				});
				const previewId = randomUUID();
				const expiresAt = this.context.now() + previewTtlMs;
				this.previews.set(previewId, {
					expiresAt,
					source,
					manifest,
					videos,
					subtitles,
					target: { ...scope, episodes },
					referenceId: target.work.reference.id,
					destinationRevision: destination.revision,
				});
				this.prune();
				this.context.options.logger.info(
					{
						event: "acquisition.manual_episode_previewed",
						workKey,
						episodes,
						videoCount: videos.length,
						suggestedVideoCount: videos.filter(({ suggested }) => suggested)
							.length,
						sourceKind: source.kind,
						durationMs: Math.round(performance.now() - started),
					},
					"Prepared a manual episode download preview.",
				);
				return {
					code: null,
					previewId,
					expiresAt,
					workTitle:
						target.work.displayTitle ?? target.work.titles[0] ?? workKey,
					episodes,
					videos,
				};
			} catch (error) {
				if (
					error instanceof DomainError ||
					signal?.aborted ||
					this.context.signal.aborted
				)
					throw error;
				const code =
					setupDeadline.aborted && error === setupDeadline.reason
						? "metadata_timeout"
						: error instanceof DownloadError
							? error.code
							: error instanceof TorrentError
								? `metadata_${error.code.replaceAll("-", "_")}`
								: null;
				if (!code) throw error;
				this.context.options.logger.warn(
					{
						event: "acquisition.manual_episode_preview_failed",
						workKey: scope.workKey,
						episodes: scope.episodes,
						code,
						durationMs: Math.round(performance.now() - started),
					},
					"Could not prepare a manual episode download preview.",
				);
				return { code };
			} finally {
				this.inspecting--;
			}
		});
	}

	async accept(input: ManualEpisodeDownloadInput) {
		const result = await this.acceptSelection(input);
		const first = result.items[0];
		if (!first?.intentId) conflict();
		return {
			accepted: true as const,
			intentId: first.intentId,
			existing: first.existing,
		};
	}

	acceptBatch(input: ManualBatchDownloadInput) {
		return this.acceptSelection(input);
	}

	private acceptSelection(
		input: ManualEpisodeDownloadInput | ManualBatchDownloadInput,
	): Promise<EpisodeBatchResult> {
		return this.context.tracked(async () => {
			const { options } = this.context;
			const { store } = options;
			const batch = "selections" in input;
			const commandFingerprint = fingerprint([
				input.previewId,
				batch ? input.selections : input.videoIndex,
			]);
			const replay = () => {
				const keys = batch
					? input.selections.map(
							({ episode }) => `manual:${input.commandId}:${episode}`,
						)
					: [input.commandId];
				const replays = keys.map((key) => {
					const prior = store.episodeCommand(key);
					if (
						prior &&
						store.episodeCommandFingerprint(key) !== commandFingerprint
					)
						conflict();
					return prior;
				});
				const first = replays[0];
				if (batch && replays.some(Boolean))
					return {
						items: input.selections.map(({ episode }, index) => ({
							episode,
							intentId: replays[index]?.id ?? null,
							existing: true,
						})),
					};
				return first
					? {
							items: [
								{ episode: first.episode, intentId: first.id, existing: true },
							],
						}
					: null;
			};
			// An accepted command can be replayed after its preview has expired or been removed.
			const previous = replay();
			if (previous) return previous;
			this.prune();
			const preview = this.previews.get(input.previewId);
			if (!preview) conflict();
			const singleEpisode = preview.target.episodes[0];
			if (!singleEpisode || (!batch && preview.target.episodes.length !== 1))
				conflict();
			const selected = batch
				? input.selections
				: [{ episode: singleEpisode, videoIndex: input.videoIndex }];
			const videos = new Map(
				preview.videos.map((video) => [video.index, video]),
			);
			const allowed = new Set(preview.target.episodes);
			if (
				!selected.length ||
				new Set(selected.map(({ episode }) => episode)).size !==
					selected.length ||
				new Set(selected.map(({ videoIndex }) => videoIndex)).size !==
					selected.length ||
				selected.some(
					({ episode, videoIndex }) =>
						!allowed.has(episode) || !videos.has(videoIndex),
				)
			)
				throw new DomainError(
					"INVALID_REQUEST",
					"Choose a different video for each requested episode.",
				);
			const { workKey } = preview.target;
			const target = await this.target(preview.target, this.context.signal);
			const destination = this.destination();
			if (
				preview.expiresAt <= this.context.now() ||
				destination?.revision !== preview.destinationRevision ||
				target.work.reference.id !== preview.referenceId
			)
				conflict();
			const result = store.transaction(() => {
				// A competing request may have accepted this command during target lookup.
				const repeated = replay();
				if (repeated) return repeated;
				if (this.previews.get(input.previewId) !== preview) conflict();
				const directory =
					store.directory(workKey) ??
					workDirectory(workKey, target.work.titles[0] ?? "Anime");
				const now = this.context.now();
				const reservations: FileSelectionReservation[] = [];
				const commands = new Map<string, string>();
				const available = new Set(target.availableEpisodes);
				const items = selected.map(({ episode, videoIndex }) => {
					const key = batch
						? `manual:${input.commandId}:${episode}`
						: input.commandId;
					const active = store.episodeIntent(workKey, episode);
					if (active) {
						store.saveEpisodeCommand(key, active.id, commandFingerprint);
						return { episode, intentId: active.id, existing: true };
					}
					if (available.has(episode))
						return { episode, intentId: null, existing: true };
					const video = videos.get(videoIndex);
					if (!video) conflict();
					const failed = this.failedTask(preview.target);
					const id = failed?.id ?? (batch ? randomUUID() : input.commandId);
					const batchId = batch ? input.commandId : failed?.oneOff?.batchId;
					const item: DownloadIntent = {
						id,
						revision: randomUUID(),
						workKey,
						candidateId: input.commandId,
						episode,
						directory,
						title: posix.basename(video.path).slice(0, 1024),
						hash: `unresolved:${randomUUID()}`,
						expectedHash: preview.manifest.hash,
						source: `manual:${id}`,
						destination,
						origin: "one-off",
						subscriptionRevision: null,
						oneOff: {
							mode: "manual",
							...(batchId ? { batchId } : {}),
						},
						acceptedTarget: {
							workKey,
							reference: target.work.reference,
							episode,
							snapshotId: target.work.snapshotId,
						},
						state: "pending",
						transfer: null,
						progress: null,
						ingestion: "not-ready",
						error: null,
						attempts: 0,
						nextAttemptAt: 0,
						observedAt: null,
						createdAt: failed?.createdAt ?? now,
						updatedAt: now,
						sourceIdentity: null,
						lastCommand: null,
					};
					if (!(failed ? store.saveIntent(item) : store.reserve(item)))
						conflict();
					reservations.push({
						item: { ...item, revision: randomUUID() },
						expectedRevision: item.revision,
						plan: {
							manifest: preview.manifest,
							videoIndex,
							subtitleIndices: preview.subtitles.get(videoIndex) ?? [],
						},
					});
					commands.set(id, key);
					return { episode, intentId: id, existing: false };
				});
				const [leader, ...additional] = reservations;
				if (leader) {
					if (
						store.planFileSelection(
							leader.item,
							leader.plan,
							leader.expectedRevision,
							additional,
						) !== "planned"
					)
						conflict();
					for (const { item, plan } of reservations) {
						const key = commands.get(item.id);
						if (!key) conflict();
						store.saveManualEpisode(
							item.id,
							preview.source,
							plan,
							leader.item.id,
						);
						store.saveEpisodeCommand(key, item.id, commandFingerprint);
						if (item.acceptedTarget)
							options.ingestion.retainTarget?.(item.acceptedTarget, item.id);
					}
					store.saveDirectory(workKey, directory);
				}
				return { items };
			});
			if (result.items.some(({ intentId }) => intentId !== null))
				this.previews.delete(input.previewId);
			options.logger.info(
				{
					event: "acquisition.manual_download_accepted",
					commandId: input.commandId,
					workKey,
					episodes: result.items.map(({ episode }) => episode),
					accepted: result.items.filter(({ existing }) => !existing).length,
				},
				"Accepted the selected torrent files.",
			);
			return result;
		});
	}

	retry(item: DownloadIntent, commandId: string) {
		const { store } = this.context.options;
		store.transaction(() => {
			if (
				item.destination.revision !== this.destination()?.revision ||
				!item.source
			)
				conflict();
			const plan = store.manualEpisodePlan(item.id);
			if (!plan) conflict();
			const transfer = item.transferId
				? store.fileSelection(item.transferId)
				: null;
			const pending = transfer?.pending;
			const lastCommand = { id: commandId, kind: "acquisition" as const };
			if (pending?.requestId === item.id) {
				this.context.save({
					...item,
					state: pending.sentAt === null ? "pending" : "unknown",
					nextAttemptAt: 0,
					lastCommand,
				});
				return;
			}
			if (item.state === "unknown" || pending || !item.acceptedTarget)
				conflict();
			const reset = this.context.save({
				...item,
				hash: `unresolved:${randomUUID()}`,
				transfer: null,
				progress: null,
				observedAt: null,
				state: "pending",
				ingestion: "not-ready",
				sourceIdentity: null,
				associationReview: null,
				error: null,
				nextAttemptAt: 0,
				lastCommand,
			});
			if (!this.context.planSelection(reset, plan).saved) conflict();
		});
		this.context.options.logger.info(
			{
				event: "acquisition.manual_episode_retry",
				intentId: item.id,
				episode: item.episode,
			},
			"Retry requested for the selected episode file.",
		);
	}

	close() {
		this.previews.clear();
	}

	private destination() {
		const { options } = this.context;
		const destination = options.store.destination();
		return destination?.validated &&
			destination.connectionGeneration === options.connectionGeneration()
			? destination
			: null;
	}
	private async target(scope: ManualTarget, signal: AbortSignal) {
		const target = await this.context.options.anime.target(
			scope.workKey,
			signal,
		);
		if (
			!scope.episodes.length ||
			target.work.format === "MOVIE" ||
			scope.episodes.some(
				(episode) =>
					!Number.isSafeInteger(episode) ||
					episode < 1 ||
					episode > (target.work.episodeCount ?? 10000),
			)
		)
			throw new DomainError(
				"INVALID_REQUEST",
				"Choose a valid regular episode.",
			);
		return target;
	}
	private failedTask(scope: ManualTarget) {
		if (!scope.task) return null;
		const task = this.context.options.store.intent(scope.task.id);
		if (
			!task ||
			task.revision !== scope.task.revision ||
			task.workKey !== scope.workKey ||
			scope.episodes.length !== 1 ||
			task.episode !== scope.episodes[0] ||
			!canSupplyManualSource(task)
		)
			conflict();
		return task;
	}
	private prune() {
		const now = this.context.now();
		let bytes = 0;
		for (const [id, preview] of this.previews) {
			if (preview.expiresAt <= now) this.previews.delete(id);
			else bytes += sourceSize(preview.source);
		}
		for (const [id, preview] of this.previews) {
			if (this.previews.size <= maximumPreviews && bytes <= maximumPreviewBytes)
				break;
			bytes -= sourceSize(preview.source);
			this.previews.delete(id);
		}
	}
}
