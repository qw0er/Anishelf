import { randomUUID } from "node:crypto";
import { abortable } from "../../../../shared/abortable.js";
import {
	coverageChoices,
	selectWithCoverage,
} from "../../coverage-planning.js";
import type { ManifestPreviewCandidate } from "../../manifest-preview.js";
import { type ReleaseEvidence, SourceError } from "../../sources/public.js";
import { builtinAcquisitionProfiles } from "../../subscriptions/public.js";
import { downloadDefaults } from "../defaults.js";
import type {
	AutomaticOneOffAuthorization,
	DownloadIntent,
	FileSelectionReservation,
} from "../domain/model.js";
import type { DownloadApplicationContext } from "./context.js";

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

	run(item: DownloadIntent, batchId: string) {
		const key = JSON.stringify([item.workKey, batchId]);
		const current = this.running.get(key);
		if (current) return current;
		const members = this.context.options.store
			.discoveringEpisodes(item.workKey)
			.filter((member) => authorization(member)?.batchId === batchId);
		const task = this.discover(members, item.workKey, batchId).finally(() =>
			this.running.delete(key),
		);
		this.running.set(key, task);
		return task;
	}

	private async discover(
		members: DownloadIntent[],
		workKey: string,
		batchId: string,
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
			const externalEpisodes = new Set(
				tasks.flatMap((task) => {
					const release = anime.assessReleaseTitle(task.name, target);
					return release.eligible && release.episode !== null
						? [release.episode]
						: [];
				}),
			);
			const active = new Set(
				tasks.flatMap(({ hash, v1Hash, v2Hash }) =>
					[hash, v1Hash, v2Hash].filter((value): value is string =>
						Boolean(value),
					),
				),
			);
			const pending = new Map<number, DownloadIntent>();
			for (const item of eligible) {
				if (target.availableEpisodes.includes(item.episode))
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
			const previews =
				inspections.length && options.manifestPreview
					? await options.manifestPreview.preview({
							candidates: inspections,
							target,
							workKey,
							scope: { startEpisode },
							signal,
						})
					: [];
			signal.throwIfAborted();
			const requested = new Set(pending.keys());
			const candidates = selectWithCoverage(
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
			const releases = new Map(entries.map((entry) => [entry.id, entry]));
			const manifests = new Map(
				previews.flatMap(({ manifest }) =>
					manifest ? [[manifest.hash, manifest] as const] : [],
				),
			);
			const rejected = new Set<string>();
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
							!deferred.has(candidate.episode),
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
			const incomplete =
				attempts.some(({ code, limited }) => code || limited) ||
				previews.some(
					({ code, manifest }) => code || manifest?.indexSource !== "client",
				) ||
				previews.length < inspections.length ||
				rejected.size > 0;
			for (const item of pending.values()) {
				if (deferred.has(item.episode)) {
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
					incomplete ? "discovery_unavailable" : "no_eligible_release",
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
			for (const item of members) stop(item, "discovery_unavailable");
			logger.warn(
				{ event: "acquisition.batch_discovery_failed", workKey, batchId },
				"Explicit download search could not finish.",
			);
		}
	}
}
