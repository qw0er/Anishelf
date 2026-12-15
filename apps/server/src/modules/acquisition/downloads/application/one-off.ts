import { randomUUID } from "node:crypto";
import type {
	EpisodeBatchRequest,
	EpisodeBatchResult,
} from "@anishelf/contracts/http";
import { DomainError } from "../../../../shared/errors.js";
import { fingerprint } from "../../../../shared/fingerprint.js";
import type { AcquisitionTarget } from "../../../identification/public.js";
import {
	acquisitionProfileFingerprint,
	builtinAcquisitionProfiles,
	defaultAcquisitionProfileId,
} from "../../subscriptions/public.js";
import type { DownloadIntent } from "../domain/model.js";
import { workDirectory } from "../domain/paths.js";
import { BatchDiscovery } from "./batch-discovery.js";
import { conflict, type DownloadApplicationContext } from "./context.js";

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

	discover(item: DownloadIntent) {
		return this.batches.run(item);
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
