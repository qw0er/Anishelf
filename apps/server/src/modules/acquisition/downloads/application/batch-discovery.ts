import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { abortable } from "../../../../shared/abortable.js";
import {
	coverageChoices,
	selectWithCoverage,
} from "../../coverage-planning.js";
import type { ManifestPreviewCandidate } from "../../manifest-preview.js";
import { activeDownloads } from "../../release-selection.js";
import { type ReleaseEvidence, SourceError } from "../../sources/public.js";
import { builtinAcquisitionProfiles } from "../../subscriptions/public.js";
import type { TorrentManifest } from "../../torrent-clients/public.js";
import { downloadDefaults } from "../defaults.js";
import { observeFileSelection } from "../domain/file-selection.js";
import type {
	AutomaticOneOffAuthorization,
	DownloadIntent,
	FileSelectionReservation,
} from "../domain/model.js";
import type { DownloadApplicationContext } from "./context.js";
import { absoluteDownloadPath, sameDownloadPath } from "./destination-paths.js";

function authorization(item: DownloadIntent) {
	return item.oneOff?.mode === "manual" ? null : item.oneOff;
}

/** One discovery pass serves all live claims from this explicit request. */
export class BatchDiscovery {
	private readonly running = new Map<string, Promise<void>>();
	constructor(
		private readonly context: DownloadApplicationContext,
		private readonly authorized: (item: DownloadIntent) => boolean,
	) {}

	run(item: DownloadIntent) {
		const batchId = authorization(item)?.batchId;
		const key = JSON.stringify([item.workKey, batchId ?? item.id]);
		const current = this.running.get(key);
		if (current) return current;
		const members = batchId
			? this.context.options.store
					.discoveringEpisodes(item.workKey)
					.filter((member) => authorization(member)?.batchId === batchId)
			: [item];
		const task = this.discover(members, item.workKey, batchId).finally(() =>
			this.running.delete(key),
		);
		this.running.set(key, task);
		return task;
	}

	private async discover(
		members: DownloadIntent[],
		workKey: string,
		batchId: string | undefined,
	) {
		const { options, signal } = this.context;
		const { anime, sources, store, logger } = options;
		const attempts: AutomaticOneOffAuthorization["discovery"] = [];
		const current = (item: DownloadIntent) =>
			store.intent(item.id)?.revision === item.revision;
		const stop = (item: DownloadIntent, error: string) => {
			if (signal.aborted || !current(item)) return;
			const oneOff = authorization(item);
			this.context.save({
				...item,
				state: "blocked",
				error,
				oneOff: oneOff && { ...oneOff, discovery: attempts },
			});
		};
		try {
			const eligible = members.filter((item) => {
				if (this.authorized(item)) return true;
				stop(item, "acquisition_configuration_changed");
				return false;
			});
			const leader = eligible[0];
			if (!leader) return;
			const profile = (options.profiles ?? builtinAcquisitionProfiles).find(
				({ id }) => id === authorization(leader)?.profileId,
			);
			const target = await anime.target(workKey, signal);
			const connection = sources.connector.settings();
			if (!profile || !target.searchTitles.length) {
				for (const item of eligible) stop(item, "discovery_unavailable");
				return;
			}
			const generation = leader.destination.connectionGeneration;
			const tasks = await options.withClient(generation, (client) =>
				client.tasks(signal),
			);
			const { hashes: active, episodes: externalEpisodes } = activeDownloads(
				tasks,
				target,
				anime.assessReleaseTitle.bind(anime),
			);
			const pending = new Map<number, DownloadIntent>();
			for (const item of eligible) {
				if (!this.authorized(item))
					stop(item, "acquisition_configuration_changed");
				else if (target.availableEpisodes.includes(item.episode))
					stop(item, "already_available");
				else if (externalEpisodes.has(item.episode))
					stop(item, "episode_downloading");
				else if (current(item)) pending.set(item.episode, item);
			}
			if (!pending.size) return;
			const entries: ReleaseEvidence[] = [];
			const inspections: ManifestPreviewCandidate[] = [];
			const refresh = eligible.some(
				(item) =>
					authorization(item)?.refreshDiscovery ||
					item.lastCommand?.kind === "acquisition",
			);
			for (const providerId of connection.providers) {
				if (
					![...pending.values()].some(
						(item) => current(item) && this.authorized(item),
					)
				)
					break;
				try {
					const publication = await abortable(
						sources.fetch(
							{
								kind: "search",
								connectionRevision: connection.generation,
								providerId,
								titles: target.searchTitles,
							},
							refresh ? { refresh: true, history: "continue" } : undefined,
						),
						signal,
					);
					publication.commit(() => {});
					attempts.push({
						providerId,
						code: null,
						limited: publication.snapshot.coverage?.limited ?? false,
					});
					for (const release of publication.snapshot.entries) {
						if (!release.download) continue;
						const entry = {
							...release,
							id: `${publication.snapshot.id}:${release.id}`,
						};
						const assessment = anime.assessReleaseTitle(entry.title, target);
						if (
							assessment.eligible &&
							assessment.episode !== null &&
							pending.has(assessment.episode)
						) {
							entries.push(entry);
						} else if (
							assessment.inspectionCandidate &&
							!assessment.eligible &&
							publication.content
						) {
							// Preview cache keys use the original publication entry ID.
							inspections.push({ publication, entry: release });
						}
					}
				} catch (error) {
					if (!(error instanceof SourceError)) throw error;
					attempts.push({ providerId, code: error.code, limited: false });
				}
			}
			const startEpisode = Math.min(...pending.keys());
			const requested = new Set(pending.keys());
			const select = (previews: Parameters<typeof selectWithCoverage>[2]) =>
				selectWithCoverage(
					{
						subscription: { workKey, startEpisode, profileId: profile.id },
						target,
						feed: { entries },
						profile,
						waitForLevels: false,
						recordLevelIndex: true,
						active,
						downloadsUnknown: false,
						now: this.context.now(),
						assessReleaseTitle: anime.assessReleaseTitle.bind(anime),
					},
					inspections.map(({ publication, entry }) => ({
						publication,
						entry: { ...entry, id: `${publication.snapshot.id}:${entry.id}` },
					})),
					previews,
					(hash) => {
						const owned = store.ownedFileSelection(hash, generation);
						return Boolean(
							owned &&
								tasks.some(
									(task) =>
										task.ownerKey === owned.ownerKey &&
										[task.hash, task.v1Hash, task.v2Hash].includes(hash),
								),
						);
					},
					requested,
				);
			const previews =
				inspections.length && options.manifestPreview
					? await options.manifestPreview.preview({
							candidates: inspections,
							target,
							workKey,
							scope:
								pending.size === 1
									? { episode: startEpisode }
									: { startEpisode },
							acceptPartial: (results) => {
								const choices = coverageChoices(
									select(results),
									target,
									startEpisode,
								);
								return (
									choices
										.flat()
										.filter(({ selection }) => selection?.levelIndex === 0)
										.length === requested.size
								);
							},
							signal,
						})
					: [];
			signal.throwIfAborted();
			const candidates = select(previews);
			const releases = new Map(entries.map((entry) => [entry.id, entry]));
			const manifests = new Map(
				previews.flatMap(({ manifest }) =>
					manifest ? [[manifest.hash, manifest] as const] : [],
				),
			);
			const rejected = new Set<string>();
			const conflicts = new Map<number, string>();
			const checkedManifests = new Map<string, string | null>();
			let supported: boolean | undefined;
			let staleSource = false;
			const deferred = new Set<number>();
			for (const [episode, item] of pending) {
				if (!current(item)) pending.delete(episode);
				else if (!this.authorized(item)) {
					stop(item, "acquisition_configuration_changed");
					pending.delete(episode);
				}
			}
			for (;;) {
				const group = coverageChoices(
					candidates.filter(
						(candidate) =>
							!rejected.has(candidate.entryId) &&
							candidate.episode !== null &&
							pending.has(candidate.episode) &&
							!deferred.has(candidate.episode) &&
							(!candidate.selection?.file ||
								!store.declinedFile(
									workKey,
									candidate.episode,
									candidate.selection.file.hash,
									candidate.selection.file.videoIndex,
								)),
					),
					target,
					startEpisode,
					true,
				)[0];
				const first = group?.[0];
				if (!group || !first) break;
				const file = first.selection?.file;
				const entry = releases.get(first.entryId);
				const source = file?.reference ?? entry?.download;
				if (!source || !sources.isContentCurrent(source)) {
					staleSource = true;
					rejected.add(first.entryId);
					continue;
				}
				const manifest = file && manifests.get(file.hash);
				const selected = group.map((candidate) => {
					const item = pending.get(candidate.episode ?? 0);
					const oneOff = item && authorization(item);
					if (!item || !oneOff) throw new Error("Missing batch claim.");
					const covered = candidate.selection?.file?.episodes;
					const value: DownloadIntent = {
						...item,
						candidateId: candidate.id,
						title: candidate.title.slice(0, 1024),
						state: "pending",
						source,
						error: null,
						nextAttemptAt: 0,
						expectedHash: file?.hash ?? entry?.hash ?? null,
						oneOff: { ...oneOff, discovery: attempts },
						acceptedTarget: {
							workKey,
							episode: item.episode,
							reference: target.work.reference,
							snapshotId: target.work.snapshotId,
							...(covered && covered.length > 1
								? { fileEpisodes: covered }
								: {}),
						},
					};
					return { item: value, file: candidate.selection?.file };
				});
				if (manifest) {
					supported ??= await options.withClient(generation, async (client) =>
						Boolean(
							client.enableFiles && (await client.probe(signal)).selectiveFiles,
						),
					);
					if (!checkedManifests.has(manifest.hash)) {
						const conflict = supported
							? await this.checkTransfer(
									manifest,
									generation,
									() =>
										sources.isContentCurrent(source) &&
										selected.every(
											({ item }) => current(item) && this.authorized(item),
										),
								)
							: "metadata_unsupported";
						checkedManifests.set(manifest.hash, conflict);
					}
					signal.throwIfAborted();
					let invalidated = false;
					for (const { item } of selected) {
						if (current(item) && this.authorized(item)) continue;
						stop(item, "acquisition_configuration_changed");
						pending.delete(item.episode);
						invalidated = true;
					}
					if (invalidated) continue;
					if (!sources.isContentCurrent(source)) {
						staleSource = true;
						rejected.add(first.entryId);
						continue;
					}
					const conflict = checkedManifests.get(manifest.hash);
					if (conflict) {
						if (conflict === "transfer_busy") {
							for (const { item } of selected) deferred.add(item.episode);
						} else {
							for (const { item } of selected)
								conflicts.set(item.episode, conflict);
							rejected.add(first.entryId);
						}
						continue;
					}

					const [primary, ...additional] = selected.map(
						({ item, file }): FileSelectionReservation => {
							if (!file) throw new Error("Missing verified file.");
							return {
								item: {
									...item,
									revision: randomUUID(),
									updatedAt: this.context.now(),
								},
								expectedRevision: item.revision,
								plan: {
									manifest,
									videoIndex: file.videoIndex,
									subtitleIndices: file.subtitleIndices,
								},
							};
						},
					);
					if (!primary) break;
					const result = store.planFileSelection(
						primary.item,
						primary.plan,
						primary.expectedRevision,
						additional,
					);
					if (result === "busy") {
						for (const { item } of selected) deferred.add(item.episode);
						continue;
					}
					if (result === "incompatible") {
						rejected.add(first.entryId);
						continue;
					}
					for (const { item } of selected)
						if (item.acceptedTarget)
							options.ingestion.retainTarget?.(item.acceptedTarget, item.id);
				} else if (file) {
					rejected.add(first.entryId);
					continue;
				} else {
					for (const { item } of selected) this.context.save(item);
				}
				for (const { item } of selected) pending.delete(item.episode);
			}
			const previewError =
				previews.length > 0 &&
				previews.every(
					({ code, manifest }) => code || manifest?.indexSource === "metainfo",
				)
					? (previews.find(({ code }) => code === "metadata_timeout")?.code ??
						previews.find(({ code }) => code)?.code ??
						"metadata_unsupported")
					: null;
			const incomplete =
				attempts.some(({ code, limited }) => code || limited) ||
				previews.some(
					({ code, manifest }) => code || manifest?.indexSource !== "client",
				) ||
				previews.length < inspections.length ||
				staleSource;
			for (const item of pending.values()) {
				if (
					deferred.has(item.episode) ||
					previews.some(({ code }) => code === "metadata_deferred")
				) {
					const oneOff = authorization(item);
					this.context.save({
						...item,
						oneOff: oneOff && { ...oneOff, refreshDiscovery: false },
						nextAttemptAt:
							this.context.now() + downloadDefaults.activeIntervalMs,
					});
					continue;
				}
				stop(
					item,
					conflicts.get(item.episode) ??
						(candidates.some(
							({ episode, reasons }) =>
								episode === item.episode &&
								reasons.includes("external_task_conflict"),
						)
							? "external_task_conflict"
							: null) ??
						previewError ??
						(incomplete ? "discovery_unavailable" : "no_eligible_release"),
				);
			}
			logger.info(
				{
					event: "acquisition.batch_discovered",
					workKey,
					batchId,
					remaining: [...pending.keys()],
					attempts,
				},
				"Finished an explicit download search.",
			);
		} catch {
			if (signal.aborted) return;
			for (const item of members)
				stop(
					item,
					this.authorized(item)
						? "discovery_unavailable"
						: "acquisition_configuration_changed",
				);
			logger.warn(
				{ event: "acquisition.batch_discovery_failed", workKey, batchId },
				"Explicit download search could not finish.",
			);
		}
	}

	private async checkTransfer(
		manifest: TorrentManifest,
		generation: string,
		current: () => boolean,
	) {
		const { options, signal } = this.context;
		const owned = options.store.ownedFileSelection(manifest.hash, generation);
		if (!owned || owned.pending) return null;
		return options.withClient(generation, async (client) => {
			const task = await client.task(
				manifest.v2Hash?.slice(0, 40) ?? manifest.hash,
				signal,
			);
			signal.throwIfAborted();
			if (!current()) return "transfer_busy";
			if (!task) {
				if (
					!options.store.updateFileSelection({
						transferId: owned.id,
						revision: owned.revision,
						release: true,
					})
				)
					return "transfer_busy";
				options.logger.info(
					{
						event: "acquisition.file_selection_released",
						transferId: owned.id,
						code: "externally_removed",
					},
					"Released ownership of a removed torrent task.",
				);
				return null;
			}
			if (task.ownerKey !== owned.ownerKey) return "external_task_conflict";
			if (!owned.observed) return null;
			if (
				!sameDownloadPath(
					task.savePath,
					join(absoluteDownloadPath(owned.destination.path), owned.directory),
				)
			)
				return "task_path_changed";
			const compatible = await client
				.files(task.hash, signal)
				.then(
					(files) =>
						JSON.stringify(observeFileSelection(manifest, files)) ===
						JSON.stringify(owned.observed),
				)
				.catch(() => false);
			return compatible ? null : "file_selection_changed";
		});
	}
}
