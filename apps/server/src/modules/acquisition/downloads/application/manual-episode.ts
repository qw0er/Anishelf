import { randomUUID } from "node:crypto";
import { posix } from "node:path";
import type {
	ManualEpisodeDownloadInput,
	ManualEpisodePreviewInput,
	ManualEpisodePreviewResult,
} from "@anishelf/contracts/http";
import { abortable } from "../../../../shared/abortable.js";
import { DomainError } from "../../../../shared/errors.js";
import { fingerprint } from "../../../../shared/fingerprint.js";
import { matchVideoSidecars } from "../../../../shared/video-sidecars.js";
import { getVideoMimeType } from "../../../resources/public.js";
import { validateManifest } from "../../manifest-preview.js";
import type { DownloadContent } from "../../sources/public.js";
import {
	TorrentError,
	type TorrentManifest,
} from "../../torrent-clients/public.js";
import { downloadDefaults } from "../defaults.js";
import { DownloadError, type DownloadIntent } from "../domain/model.js";
import { workDirectory } from "../domain/paths.js";
import { inspectTorrentContent } from "../infrastructure/torrent.js";
import { conflict, type DownloadApplicationContext } from "./context.js";

const previewTtlMs = 5 * 60_000;
const maximumPreviews = 32;
const maximumPreviewBytes = 32 * 1024 * 1024;
type ManualTarget = Pick<
	ManualEpisodePreviewInput,
	"workKey" | "episode" | "task"
>;
type ManualVideo = Extract<
	ManualEpisodePreviewResult,
	{ code: null }
>["videos"][number];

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
		["no_eligible_release", "discovery_unavailable"].includes(item.error ?? "")
	);
}

export class ManualEpisodeDownloads {
	private readonly previews = new Map<string, SavedPreview>();
	private inspecting = 0;
	constructor(private readonly context: DownloadApplicationContext) {}

	preview(
		input: ManualEpisodePreviewInput,
		signal?: AbortSignal,
	): Promise<ManualEpisodePreviewResult> {
		return this.context.tracked(async () => {
			if (this.inspecting >= downloadDefaults.maximumConcurrent)
				return { code: "metadata_busy" };
			this.inspecting++;
			const deadline = AbortSignal.timeout(8_000);
			const bounded = AbortSignal.any([
				deadline,
				this.context.signal,
				...(signal ? [signal] : []),
			]);
			try {
				const source = sourceContent(input.source);
				const destination = this.destination();
				if (!destination)
					throw new DownloadError("manual_destination_required");
				const { workKey, episode, task } = input;
				const scope = { workKey, episode, ...(task ? { task } : {}) };
				this.failedTask(scope);
				const target = await abortable(this.target(scope, bounded), bounded);
				const torrent = await inspectTorrentContent(source, null);
				const manifest = await abortable(
					this.context.options.withClient(
						destination.connectionGeneration,
						async (client) => {
							if (
								!client.inspectMetadata ||
								!client.enableFiles ||
								!(await client.probe(bounded)).selectiveFiles
							)
								throw new DownloadError("metadata_unsupported");
							bounded.throwIfAborted();
							const result = await client.inspectMetadata(
								{ source: torrent.source, expectedHash: torrent.hash },
								bounded,
							);
							if (result?.indexSource !== "client")
								throw new DownloadError("metadata_unsupported");
							if (result.files.some((file, index) => file.index !== index))
								throw new DownloadError("invalid_torrent_manifest");
							return validateManifest(result, torrent.hash);
						},
					),
					bounded,
				);
				bounded.throwIfAborted();
				if (this.destination()?.revision !== destination.revision) conflict();
				const available = manifest.files.filter(({ path }) =>
					getVideoMimeType(path),
				);
				if (!available.length) throw new DownloadError("manual_no_video");
				const subtitles = matchVideoSidecars(manifest.files, available);
				const videos = available.map(({ index, path, sizeBytes }) => {
					const assessment = this.context.options.anime.assessReleaseTitle(
						posix.basename(path),
						target,
					);
					return {
						index,
						path,
						sizeBytes,
						suggested: assessment.eligible && assessment.episode === episode,
						subtitles: (subtitles.get(index) ?? []).map(
							(sidecar) => manifest.files[sidecar]?.path ?? "",
						),
					};
				});
				const previewId = randomUUID();
				const expiresAt = this.context.now() + previewTtlMs;
				this.previews.set(previewId, {
					expiresAt,
					source,
					manifest,
					videos,
					subtitles,
					target: scope,
					referenceId: target.work.reference.id,
					destinationRevision: destination.revision,
				});
				this.prune();
				this.context.options.logger.info(
					{
						event: "acquisition.manual_episode_previewed",
						episode,
						videoCount: videos.length,
						sourceKind: source.kind,
					},
					"Prepared a manual episode download preview.",
				);
				return {
					code: null,
					previewId,
					expiresAt,
					workTitle:
						target.work.displayTitle ?? target.work.titles[0] ?? workKey,
					episode,
					videos,
				};
			} catch (error) {
				if (
					error instanceof DomainError ||
					signal?.aborted ||
					this.context.signal.aborted
				)
					throw error;
				const code = deadline.aborted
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
						episode: input.episode,
						code,
					},
					"Could not prepare a manual episode download preview.",
				);
				return { code };
			} finally {
				this.inspecting--;
			}
		});
	}

	accept(input: ManualEpisodeDownloadInput) {
		return this.context.tracked(async () => {
			const { options } = this.context;
			const { store } = options;
			const commandFingerprint = fingerprint([
				input.previewId,
				input.videoIndex,
			]);
			const replay = () => {
				const previous = store.episodeCommand(input.commandId);
				if (!previous) return null;
				if (
					store.episodeCommandFingerprint(input.commandId) !==
					commandFingerprint
				)
					conflict();
				return {
					accepted: true as const,
					intentId: previous.id,
					existing: true,
				};
			};
			const previous = replay();
			if (previous) return previous;
			this.prune();
			const preview = this.previews.get(input.previewId);
			if (!preview) conflict();
			const video = preview.videos.find(
				({ index }) => index === input.videoIndex,
			);
			if (!video)
				throw new DomainError(
					"INVALID_REQUEST",
					"Choose a video from this torrent preview.",
				);
			const { workKey, episode } = preview.target;
			const target = await this.target(preview.target, this.context.signal);
			const destination = this.destination();
			if (
				preview.expiresAt <= this.context.now() ||
				destination?.revision !== preview.destinationRevision ||
				target.work.reference.id !== preview.referenceId
			)
				conflict();
			return store.transaction(() => {
				const repeated = replay();
				if (repeated) return repeated;
				if (this.previews.get(input.previewId) !== preview) conflict();
				const active = store.episodeIntent(workKey, episode);
				if (active) {
					store.saveEpisodeCommand(
						input.commandId,
						active.id,
						commandFingerprint,
					);
					this.previews.delete(input.previewId);
					return {
						accepted: true as const,
						intentId: active.id,
						existing: true,
					};
				}
				const failed = this.failedTask(preview.target);
				const now = this.context.now();
				const id = failed?.id ?? input.commandId;
				const directory =
					store.directory(workKey) ??
					workDirectory(workKey, target.work.titles[0] ?? "Anime");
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
					oneOff: { mode: "manual" },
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
				const plan = {
					manifest: preview.manifest,
					videoIndex: video.index,
					subtitleIndices: preview.subtitles.get(video.index) ?? [],
				};
				if (!(failed ? store.saveIntent(item) : store.reserve(item)))
					conflict();
				if (!this.context.planSelection(item, plan).saved) conflict();
				store.saveManualEpisode(id, preview.source, plan);
				store.saveEpisodeCommand(input.commandId, id, commandFingerprint);
				store.saveDirectory(workKey, directory);
				this.previews.delete(input.previewId);
				options.logger.info(
					{
						event: "acquisition.manual_episode_accepted",
						intentId: id,
						episode,
						videoIndex: video.index,
						reused: Boolean(failed),
					},
					"Accepted a manual episode download.",
				);
				return { accepted: true as const, intentId: id, existing: false };
			});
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
			!Number.isSafeInteger(scope.episode) ||
			scope.episode < 1 ||
			scope.episode > 10000 ||
			target.work.format === "MOVIE" ||
			(target.work.episodeCount !== null &&
				scope.episode > target.work.episodeCount)
		)
			throw new DomainError(
				"INVALID_REQUEST",
				"Choose a valid regular episode.",
			);
		if (target.availableEpisodes.includes(scope.episode))
			throw new DomainError(
				"ACQUISITION_CONFLICT",
				"This episode is already available locally.",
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
			task.episode !== scope.episode ||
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
