import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type {
	EpisodeBatchRequest,
	EpisodeBatchResult,
} from "@anishelf/contracts/http";
import { abortable } from "../../../../shared/abortable.js";
import { DomainError } from "../../../../shared/errors.js";
import { fingerprint } from "../../../../shared/fingerprint.js";
import type { AcquisitionTarget } from "../../../anime/public.js";
import type { ManifestPreviewCandidate } from "../../manifest-preview.js";
import { selectCandidates } from "../../release-selection.js";
import { type ReleaseEvidence, SourceError } from "../../sources/public.js";
import {
	acquisitionProfileFingerprint,
	builtinAcquisitionProfiles,
	defaultAcquisitionProfileId,
} from "../../subscriptions/public.js";
import { downloadDefaults } from "../defaults.js";
import { observeFileSelection } from "../domain/file-selection.js";
import {
	type AutomaticOneOffAuthorization,
	DownloadError,
	type DownloadIntent,
} from "../domain/model.js";
import { workDirectory } from "../domain/paths.js";
import { BatchDiscovery } from "./batch-discovery.js";
import {
	conflict,
	type DownloadApplicationContext,
	type DownloadExecution,
} from "./context.js";
import { absoluteDownloadPath, sameDownloadPath } from "./destination-paths.js";
import { episodeFileOptions } from "./episode-file-options.js";

/** One explicit episode request owns its discovery and permission; no subscription writes. */
export class OneOffDownloads {
	private readonly batches: BatchDiscovery;
	constructor(private readonly context: DownloadApplicationContext) {
		this.batches = new BatchDiscovery(context, (item) => this.authorized(item));
	}
	private configuration() {
		const { options } = this.context;
		const destination = options.store.destination();
		const sources = options.sources.connector.settings();
		const profileId =
			options.defaultProfileId?.() ?? defaultAcquisitionProfileId;
		const profile = (options.profiles ?? builtinAcquisitionProfiles).find(
			(value) => value.id === profileId,
		);
		if (
			!destination?.validated ||
			destination.connectionGeneration !== options.connectionGeneration() ||
			!sources.ready ||
			!sources.providers.length ||
			!profile
		)
			throw new DomainError(
				"ACQUISITION_UNAVAILABLE",
				"Configure and validate download settings and source sites first.",
			);
		return { destination, sources, profile };
	}
	authorized(item: DownloadIntent) {
		if (item.oneOff?.mode === "manual") {
			const { options } = this.context;
			const destination = options.store.destination();
			return Boolean(
				item.source &&
					destination?.validated &&
					destination.revision === item.destination.revision &&
					destination.connectionGeneration === options.connectionGeneration(),
			);
		}
		try {
			const config = this.configuration();
			return Boolean(
				item.oneOff &&
					config.destination.revision === item.destination.revision &&
					config.sources.generation === item.oneOff.sourceGeneration &&
					config.profile.id === item.oneOff.profileId &&
					acquisitionProfileFingerprint(config.profile) ===
						item.oneOff.profileFingerprint,
			);
		} catch {
			return false;
		}
	}
	canRetry(item: DownloadIntent) {
		if (
			!item.oneOff ||
			!(
				["missing", "blocked", "unknown"].includes(item.state) ||
				(item.state === "pending" && item.error)
			)
		)
			return false;
		if (item.oneOff.mode === "manual") return this.authorized(item);
		try {
			this.configuration();
			return true;
		} catch {
			return false;
		}
	}
	accept(input: { workKey: string; episode: number; commandId: string }) {
		return this.context.tracked(async () => {
			const { options } = this.context;
			if (
				!Number.isSafeInteger(input.episode) ||
				input.episode < 1 ||
				input.episode > 10000 ||
				!/^[0-9a-f-]{36}$/i.test(input.commandId)
			)
				throw new DomainError("INVALID_REQUEST", "Invalid episode request.");
			const existingRequest = () => {
				const replay = options.store.episodeCommand(input.commandId);
				if (replay && options.store.episodeCommandFingerprint(input.commandId))
					conflict();
				const existing =
					replay ?? options.store.episodeIntent(input.workKey, input.episode);
				if (!existing) return null;
				if (
					existing.workKey !== input.workKey ||
					existing.episode !== input.episode
				)
					conflict();
				if (!replay) {
					options.store.saveEpisodeCommand(input.commandId, existing.id);
					options.logger.info(
						{
							event: "acquisition.episode_claim_joined",
							intentId: existing.id,
							workKey: input.workKey,
							episode: input.episode,
						},
						"Single-episode command joined an existing claim.",
					);
				}
				return {
					accepted: true as const,
					intentId: existing.id,
					existing: true,
				};
			};
			const existing = options.store.transaction(existingRequest);
			if (existing) return existing;
			const config = this.configuration();
			const target = await options.anime.target(
				input.workKey,
				this.context.signal,
			);
			this.context.open();
			if (
				target.work.format === "MOVIE" ||
				(target.work.episodeCount !== null &&
					input.episode > target.work.episodeCount)
			)
				throw new DomainError(
					"INVALID_REQUEST",
					"This episode cannot be acquired individually.",
				);
			if (target.availableEpisodes.includes(input.episode))
				throw new DomainError(
					"ACQUISITION_CONFLICT",
					"This episode is already available locally.",
				);
			const item = this.createIntent(input, config, target);
			const accepted = options.store.transaction(() => {
				const prior = existingRequest();
				if (prior) return prior;
				if (!this.authorized(item) || !options.store.reserve(item)) conflict();
				options.store.saveEpisodeCommand(input.commandId, item.id);
				options.store.saveDirectory(item.workKey, item.directory);
				return { accepted: true as const, intentId: item.id, existing: false };
			});
			if (accepted.existing) return accepted;
			options.logger.info(
				{
					event: "acquisition.episode_requested",
					intentId: item.id,
					workKey: item.workKey,
					episode: item.episode,
				},
				"Single-episode acquisition accepted.",
			);
			return accepted;
		});
	}
	acceptBatch(input: EpisodeBatchRequest): Promise<EpisodeBatchResult> {
		return this.context.tracked(async () => {
			const { store, anime, logger } = this.context.options;
			const { workKey, episodes, commandId, retry = false } = input;
			const unique = [...new Set(episodes)].sort((a, b) => a - b);
			const target = await anime.target(workKey, this.context.signal);
			if (
				!unique.length ||
				target.work.format === "MOVIE" ||
				unique.some(
					(episode) =>
						!Number.isSafeInteger(episode) ||
						episode < 1 ||
						episode > (target.work.episodeCount ?? 10000),
				)
			)
				throw new DomainError(
					"INVALID_REQUEST",
					"Choose valid regular episodes.",
				);

			const items = store.transaction(() => {
				this.context.open();
				const batchKey = `batch:${commandId}`;
				const scope = fingerprint([workKey, unique, retry]);
				const previous = store.episodeCommandFingerprint(batchKey);
				if (previous && previous !== scope) conflict();
				let config: ReturnType<OneOffDownloads["configuration"]> | undefined;
				const items = unique.map((episode) => {
					const key = `batch:${commandId}:${episode}`;
					const replay = store.episodeCommand(key);
					if (
						replay &&
						(replay.workKey !== workKey || replay.episode !== episode)
					)
						conflict();
					if (target.availableEpisodes.includes(episode))
						return { episode, intentId: null, existing: true };
					const existing = replay ?? store.episodeIntent(workKey, episode);
					if (existing) {
						if (!replay) store.saveEpisodeCommand(key, existing.id);
						return { episode, intentId: existing.id, existing: true };
					}
					config ??= this.configuration();
					const item = this.createIntent(
						{ workKey, episode, commandId: randomUUID() },
						config,
						target,
						{ id: commandId, retry },
					);
					if (!store.reserve(item)) conflict();
					store.saveDirectory(workKey, item.directory);
					store.saveEpisodeCommand(key, item.id);
					return { episode, intentId: item.id, existing: false };
				});
				const persisted = items.find(
					({ intentId }) => intentId !== null,
				)?.intentId;
				if (persisted && !previous)
					store.saveEpisodeCommand(batchKey, persisted, scope);
				return items;
			});
			logger.info(
				{
					event: "acquisition.batch_requested",
					workKey,
					commandId,
					requested: unique.length,
					accepted: items.filter(({ existing }) => !existing).length,
				},
				"Accepted an explicit episode download request.",
			);
			return { items };
		});
	}

	private createIntent(
		input: { workKey: string; episode: number; commandId: string },
		config: ReturnType<OneOffDownloads["configuration"]>,
		target: AcquisitionTarget,
		batch?: { id: string; retry: boolean },
	): DownloadIntent {
		const now = this.context.now();
		const { options } = this.context;
		return {
			id: input.commandId,
			revision: randomUUID(),
			workKey: input.workKey,
			candidateId: input.commandId,
			episode: input.episode,
			title: (target.work.titles[0] ?? "Anime").slice(0, 1024),
			hash: `unresolved:${randomUUID()}`,
			expectedHash: null,
			source: "",
			destination: config.destination,
			directory:
				options.store.directory(input.workKey) ??
				workDirectory(input.workKey, target.work.titles[0] ?? "Anime"),
			origin: "one-off",
			subscriptionRevision: null,
			oneOff: {
				...configToAuthorization(config),
				...(batch ? { batchId: batch.id, refreshDiscovery: batch.retry } : {}),
				discovery: [],
			},
			state: "discovering",
			transfer: null,
			progress: null,
			ingestion: "not-ready",
			error: null,
			attempts: 0,
			nextAttemptAt: 0,
			observedAt: null,
			createdAt: now,
			updatedAt: now,
			sourceIdentity: null,
			lastCommand: null,
		};
	}

	discoverBatch(item: DownloadIntent, batchId: string) {
		return this.batches.run(item, batchId);
	}

	/** Explicit retry adopts current settings, while uncertain submissions retain their identity. */
	prepareRetry(item: DownloadIntent): DownloadIntent {
		const oneOff = item.oneOff;
		if (oneOff?.mode === "manual") conflict();
		const config = this.configuration();
		const selective = item.transferId
			? this.context.options.store.fileSelection(item.transferId)
			: null;
		if (selective?.pending?.requestId === item.id)
			return {
				...item,
				state: selective.pending.sentAt === null ? "pending" : "unknown",
			};
		if (selective)
			item = {
				...item,
				source: "",
				expectedHash: null,
				hash: `unresolved:${randomUUID()}`,
				sourceIdentity: null,
				associationReview: null,
			};
		const uncertain =
			oneOff?.uncertainSubmission ||
			item.state === "unknown" ||
			item.error === "submission_unconfirmed" ||
			(item.error === "downloader_configuration_changed" &&
				!item.hash.startsWith("unresolved:"));
		const reconcileOnly = Boolean(
			uncertain &&
				(oneOff?.reconcileOnly ||
					!this.authorized(item) ||
					!this.context.options.sources.isContentCurrent(item.source)),
		);
		const rediscover =
			!uncertain &&
			(!item.source ||
				!this.context.options.sources.isContentCurrent(item.source) ||
				oneOff?.profileId !== config.profile.id ||
				oneOff.profileFingerprint !==
					acquisitionProfileFingerprint(config.profile));
		return {
			...item,
			destination: config.destination,
			oneOff: {
				profileId: config.profile.id,
				profileFingerprint: acquisitionProfileFingerprint(config.profile),
				sourceGeneration: config.sources.generation,
				uncertainSubmission: uncertain,
				reconcileOnly,
				...(oneOff?.batchId ? { batchId: oneOff.batchId } : {}),
				discovery: oneOff?.discovery ?? [],
			},
			state: reconcileOnly ? "unknown" : rediscover ? "discovering" : "pending",
			...(rediscover
				? { source: "", expectedHash: null, hash: `unresolved:${randomUUID()}` }
				: {}),
		};
	}
	async discover(execution: DownloadExecution) {
		const { options } = this.context;
		const initial = execution.current;
		const attempts: AutomaticOneOffAuthorization["discovery"] = [];
		const guard = () => {
			this.context.open();
			if (
				options.store.intent(initial.id)?.revision !==
					execution.current.revision ||
				!this.authorized(execution.current)
			)
				throw new DownloadError("acquisition_configuration_changed");
		};
		try {
			guard();
			const config = this.configuration();
			const target = await options.anime.target(
				initial.workKey,
				this.context.signal,
			);
			guard();
			if (target.availableEpisodes.includes(initial.episode))
				throw new DownloadError("already_available");
			const titles = target.searchTitles;
			if (!titles.length) throw new DownloadError("discovery_unavailable");
			const tasks = await options.withClient(
				initial.destination.connectionGeneration,
				async (client) => {
					const tasks = await client.tasks(this.context.signal);
					if (
						tasks.some((task) => {
							const assessment = options.anime.assessReleaseTitle(
								task.name,
								target,
							);
							return (
								assessment.eligible && assessment.episode === initial.episode
							);
						})
					)
						throw new DownloadError("episode_downloading");
					return tasks;
				},
			);
			const hashes = new Set(
				tasks.flatMap((task) =>
					[task.hash, task.v1Hash, task.v2Hash].filter((hash): hash is string =>
						Boolean(hash),
					),
				),
			);
			guard();
			const entries: ReleaseEvidence[] = [];
			const inspection: ManifestPreviewCandidate[] = [];
			for (const providerId of config.sources.providers) {
				try {
					const publication = await abortable(
						options.sources.fetch(
							{
								kind: "search",
								connectionRevision: config.sources.generation,
								providerId,
								titles,
							},
							initial.lastCommand?.kind === "acquisition"
								? { refresh: true, history: "continue" }
								: undefined,
						),
						this.context.signal,
					);
					guard();
					publication.commit(() => {});
					attempts.push({
						providerId,
						code: null,
						limited: publication.snapshot.coverage?.limited ?? false,
					});
					let packsRequiringInspection = 0;
					for (const entry of publication.snapshot.entries) {
						const assessment = options.anime.assessReleaseTitle(
							entry.title,
							target,
						);
						if (assessment.inspectionCandidate && !assessment.eligible) {
							packsRequiringInspection++;
							if (
								options.manifestPreview &&
								publication.content &&
								entry.download
							)
								inspection.push({ publication, entry });
						}
						if (
							!assessment.eligible ||
							assessment.episode !== initial.episode ||
							!entry.download
						)
							continue;
						// Namespace provider IDs so one provider cannot overwrite another's evidence.
						entries.push({
							...entry,
							id: `${publication.snapshot.id}:${entry.id}`,
						});
					}
					if (packsRequiringInspection)
						options.logger.info(
							{
								event: "acquisition.episode_packs_found",
								intentId: initial.id,
								providerId,
								count: packsRequiringInspection,
								reason: "pack_requires_inspection",
							},
							"Found publications requiring file inspection during episode discovery.",
						);
				} catch (error) {
					guard();
					if (!(error instanceof SourceError)) throw error;
					attempts.push({ providerId, code: error.code, limited: false });
					options.logger.warn(
						{
							event: "acquisition.episode_source_failed",
							intentId: initial.id,
							providerId,
							code: error.code,
						},
						"Single-episode source discovery failed.",
					);
				}
			}
			guard();
			const policy = {
				subscription: {
					workKey: initial.workKey,
					startEpisode: initial.episode,
					profileId: config.profile.id,
				},
				target,
				profile: config.profile,
				now: this.context.now(),
			};
			const acceptedTarget = {
				workKey: initial.workKey,
				reference: target.work.reference,
				episode: initial.episode,
				snapshotId: target.work.snapshotId,
			};
			const candidates = selectCandidates({
				...policy,
				feed: { entries },
				waitForLevels: false,
				recordLevelIndex: true,
				active: hashes,
				downloadsUnknown: false,
				assessReleaseTitle: options.anime.assessReleaseTitle.bind(
					options.anime,
				),
			});
			const chosen = candidates.find(
				(candidate) => candidate.status === "selected",
			);
			const entry =
				chosen && entries.find((entry) => entry.id === chosen.entryId);
			const singleLevel = chosen?.selection?.levelIndex ?? Infinity;
			let incompleteInspection = false;
			if (singleLevel > 0 && inspection.length && options.manifestPreview) {
				const previews = await options.manifestPreview.preview({
					candidates: inspection,
					target,
					workKey: initial.workKey,
					scope: { episode: initial.episode },
					signal: this.context.signal,
				});
				guard();
				incompleteInspection =
					previews.length < inspection.length ||
					previews.some(
						({ code, manifest }) =>
							code !== null || manifest?.indexSource !== "client",
					);
				const choices = episodeFileOptions({
					inspection,
					previews,
					policy,
					episode: initial.episode,
					assessTitle: options.anime.assessReleaseTitle.bind(options.anime),
				}).filter(
					({ candidate }) =>
						(candidate.selection?.levelIndex ?? Infinity) < singleLevel,
				);
				if (choices.length) {
					const generation = initial.destination.connectionGeneration;
					const supported = await options.withClient(
						generation,
						async (client) =>
							Boolean(
								client.enableFiles &&
									(await client.probe(this.context.signal)).selectiveFiles,
							),
					);
					guard();
					let busy = false;
					let conflictCode: string | undefined;
					if (!supported && !entry?.download)
						throw new DownloadError("metadata_unsupported");
					for (const choice of supported ? choices : []) {
						if (!options.sources.isContentCurrent(choice.source)) continue;
						const hash = choice.plan.manifest.hash;
						const owned = options.store.ownedFileSelection(hash, generation);
						const task =
							owned && !owned.pending
								? await options.withClient(generation, (client) =>
										client.task(
											owned.manifest.v2Hash?.slice(0, 40) ?? hash,
											this.context.signal,
										),
									)
								: tasks.find((entry) =>
										[entry.hash, entry.v1Hash, entry.v2Hash].includes(hash),
									);
						guard();
						if (task && (!owned || task.ownerKey !== owned.ownerKey)) {
							conflictCode ??= "external_task_conflict";
							continue;
						}
						if (!task && owned && !owned.pending) {
							if (
								!options.store.updateFileSelection({
									transferId: owned.id,
									revision: owned.revision,
									release: true,
								})
							) {
								busy = true;
								continue;
							}
							options.logger.info(
								{
									event: "acquisition.file_selection_released",
									transferId: owned.id,
									code: "externally_removed",
								},
								"Released ownership of a removed torrent task.",
							);
						}
						if (task && owned?.observed && !owned.pending) {
							if (
								!sameDownloadPath(
									task.savePath,
									join(
										absoluteDownloadPath(owned.destination.path),
										owned.directory,
									),
								)
							) {
								conflictCode ??= "task_path_changed";
								continue;
							}
							const compatible = await options
								.withClient(generation, async (client) => {
									const files = await client.files(
										task.hash,
										this.context.signal,
									);
									return (
										JSON.stringify(
											observeFileSelection(choice.plan.manifest, files),
										) === JSON.stringify(owned.observed)
									);
								})
								.catch(() => false);
							guard();
							if (!compatible) {
								conflictCode ??= "file_selection_changed";
								continue;
							}
						}
						const result = execution.planSelection(
							{
								...execution.current,
								acceptedTarget,
								candidateId: choice.candidate.id,
								title: choice.candidate.title.slice(0, 1024),
								source: choice.source,
								expectedHash: hash,
								state: "pending",
								error: null,
								nextAttemptAt: 0,
								oneOff: {
									...configToAuthorization(config),
									discovery: attempts,
								},
							},
							choice.plan,
						);
						if (result === "planned") return;
						if (result === "busy") busy = true;
					}
					if (busy && !entry?.download) {
						execution.save({
							...execution.current,
							error: null,
							nextAttemptAt:
								this.context.now() + downloadDefaults.activeIntervalMs,
						});
						return;
					}
					if (conflictCode && !entry?.download)
						throw new DownloadError(conflictCode);
				}
				if (
					!entry?.download &&
					previews.some(
						({ manifest }) => manifest?.indexSource === "metainfo",
					) &&
					previews.every(({ manifest }) => manifest?.indexSource !== "client")
				)
					throw new DownloadError("metadata_unsupported");
				if (
					!entry?.download &&
					previews.length &&
					previews.every(({ code }) => code !== null)
				) {
					const codes = previews.map(({ code }) => code);
					const reason = [
						"metadata_timeout",
						"metadata_unsupported",
						"torrent_identity_conflict",
						"invalid_file_path",
						"source_changed",
					].find((code) => codes.includes(code));
					throw new DownloadError(reason ?? "torrent_unavailable");
				}
			}
			if (!chosen || !entry?.download)
				throw new DownloadError(
					incompleteInspection ||
						attempts.some((attempt) => attempt.code || attempt.limited)
						? "discovery_unavailable"
						: "no_eligible_release",
				);
			if (!options.sources.isContentCurrent(entry.download))
				throw new DownloadError("source_changed");
			execution.save({
				...execution.current,
				acceptedTarget,
				candidateId: chosen.id,
				title: chosen.title.slice(0, 1024),
				source: entry.download,
				expectedHash: entry.hash,
				state: "pending",
				oneOff: { ...configToAuthorization(config), discovery: attempts },
				error: null,
			});
			options.logger.info(
				{
					event: "acquisition.episode_release_selected",
					intentId: initial.id,
					episode: initial.episode,
					providers: attempts.length,
				},
				"Single-episode release selected without subscription waiting.",
			);
		} catch (error) {
			if (
				this.context.signal.aborted ||
				options.store.intent(initial.id)?.revision !==
					execution.current.revision
			)
				return;
			const code =
				error instanceof DownloadError ? error.code : "discovery_unavailable";
			execution.save({
				...execution.current,
				state: "blocked",
				error: code,
				oneOff:
					initial.oneOff && initial.oneOff.mode !== "manual"
						? { ...initial.oneOff, discovery: attempts }
						: null,
			});
			options.logger.warn(
				{
					event: "acquisition.episode_discovery_stopped",
					intentId: initial.id,
					code,
				},
				"Single-episode discovery stopped; explicit retry is available.",
			);
		}
	}
}

function configToAuthorization(config: {
	profile: Parameters<typeof acquisitionProfileFingerprint>[0];
	sources: { generation: string };
}) {
	return {
		profileId: config.profile.id,
		profileFingerprint: acquisitionProfileFingerprint(config.profile),
		sourceGeneration: config.sources.generation,
	};
}
