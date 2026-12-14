import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { workKey } from "@anishelf/contracts/references";
import type { Logger } from "pino";
import type { ReferenceRegistry } from "../../../../identity/public.js";
import { metadataDefaults } from "../defaults.js";
import type {
	CachedMetadata,
	MetadataSnapshot,
	WorkDetails,
	WorkReference,
	WorkSummary,
} from "../domain/model.js";
import {
	type ArtworkEvidence,
	type CollaborationEvidence,
	type ProjectDocument,
	readDocumentEvidences,
} from "../domain/project-document.js";
import { projectDetails, projectSummary } from "../domain/projection.js";
import type * as Source from "../domain/source-model.js";
import type { MetadataStore, SourceMetadataApi } from "../ports.js";
import { metadataStorage } from "./operations.js";
import { projectEnvelope, projectPage } from "./results.js";

function fallbackFreshnessMs(kind: MetadataSnapshot["kind"]): number {
	if (kind === "relations") return metadataDefaults.relationsFreshMs;
	if (kind === "airing") return metadataDefaults.airingFreshMs;
	return metadataDefaults.detailFreshMs;
}

export class MetadataSnapshots {
	constructor(
		private readonly source: Pick<SourceMetadataApi, "snapshot" | "current">,
		private readonly store: Pick<
			MetadataStore,
			"get" | "save" | "touch" | "prune" | "current"
		>,
		private readonly identities: Pick<
			ReferenceRegistry,
			"referenceForExternal"
		>,
		private readonly logger?: Logger,
		private readonly policyVersion: (
			capability: string,
		) => string | undefined = (capability) =>
			capability === "titles"
				? metadataDefaults.nameVerificationVersion
				: undefined,
	) {}
	private storage<T>(operation: () => T): T {
		return metadataStorage(operation, this.logger);
	}
	document(id: string): ProjectDocument | null {
		const entry = this.storage(() => this.store.get(id));
		return entry?.key.startsWith("project:")
			? (entry.data as ProjectDocument)
			: null;
	}
	currentDetail(reference: WorkReference): ProjectDocument | null {
		const entry = this.storage(() =>
			this.store.current(
				workKey({ provider: "metadata", mediaType: "anime", id: reference.id }),
			),
		);
		if (!entry?.key.startsWith("project:")) return null;
		const document = entry.data as ProjectDocument;
		return document.project.kind === "detail" ? document : null;
	}
	/** Reuse verified collaboration results after restart only while all immutable source versions agree. */
	reuseDetail(
		document: ProjectDocument | null,
		value: CachedMetadata<Source.WorkDetails>,
	): CachedMetadata<WorkDetails> | null {
		const evidences = readDocumentEvidences(document);
		if (document?.project.kind !== "detail" || !evidences.length) return null;
		const peerEntries: CachedMetadata<Source.WorkDetails>[] = [];
		for (const proof of evidences) {
			if (proof.originSnapshotId !== value.snapshotId || !proof.peers.length)
				return null;
			const expectedVersion = this.policyVersion(proof.capability);
			if (proof.verificationVersion !== expectedVersion) {
				this.logger?.debug(
					{
						event: "metadata.persisted_names_invalidated",
						capability: proof.capability,
						reason: "verification-policy-changed",
						verificationVersion: proof.verificationVersion ?? null,
						expectedVersion: expectedVersion ?? null,
					},
					"Persisted collaboration evidence requires verification under the current policy.",
				);
				return null;
			}
			for (const entry of proof.peers) {
				const peer = this.source.current(entry.peer);
				if (!peer || peer.snapshotId !== entry.snapshotId) {
					this.logger?.debug(
						{
							event: "metadata.persisted_names_invalidated",
							capability: proof.capability,
							reason: "peer-source-changed-or-missing",
						},
						"Persisted collaboration evidence requires unchanged peer source evidence.",
					);
					return null;
				}
				peerEntries.push(peer);
			}
		}
		this.logger?.trace(
			{
				event: "metadata.persisted_names_reused",
				workId: document.project.data.reference.id,
			},
			"Collaboration evidence restored from unchanged source snapshots.",
		);
		return this.save(
			"detail",
			{
				...value,
				data: document.project.data,
				stale: value.stale || peerEntries.some((peer) => peer.stale),
				refreshing:
					value.refreshing || peerEntries.some((peer) => peer.refreshing),
				refreshError:
					value.refreshError ??
					peerEntries.find((peer) => peer.refreshError)?.refreshError ??
					null,
			},
			document.artwork,
			evidences,
		);
	}
	save<T>(
		kind: MetadataSnapshot["kind"],
		value: CachedMetadata<T>,
		artwork: ArtworkEvidence = {},
		evidences: readonly CollaborationEvidence[] = [],
	): CachedMetadata<T> {
		const activeEvidences = evidences.length ? [...evidences] : undefined;
		// Self-contained, immutable project evidence survives source cache eviction and later refreshes.
		const id = `project:${createHash("sha256")
			.update(
				JSON.stringify(
					activeEvidences
						? [kind, value.snapshotId, value.data, artwork, activeEvidences]
						: [kind, value.snapshotId, value.data, artwork],
				),
			)
			.digest("hex")}`;
		const result = { ...value, snapshotId: id };
		const previous = this.document(id);
		if (
			previous?.project.fetchedAt === result.fetchedAt &&
			previous.project.stale === result.stale &&
			previous.project.refreshing === result.refreshing &&
			isDeepStrictEqual(previous.project.refreshError, result.refreshError) &&
			isDeepStrictEqual(previous.evidences, activeEvidences)
		) {
			// The ID covers the payload. Check stored proof too because older rows can lack verified names.
			this.storage(() => this.store.touch(id, Date.now()));
			return result;
		}
		const sourceIds = [
			...new Set([
				...value.snapshotId.split(":").filter(Boolean),
				...(activeEvidences?.flatMap((evidence) =>
					evidence.peers.map((peer) => peer.snapshotId),
				) ?? []),
			]),
		];
		const entries = sourceIds.flatMap((id) => {
			const entry = this.store.get(id);
			return entry ? [entry] : [];
		});
		const data: ProjectDocument = {
			...(activeEvidences ? { evidences: activeEvidences } : {}),
			sourceIds,
			project: { kind, ...result } as MetadataSnapshot,
			artwork,
		};
		this.storage(() =>
			this.store.save({
				id,
				key: id,
				kind,
				data,
				fetchedAt: value.fetchedAt,
				expiresAt: entries.length
					? Math.min(...entries.map((entry) => entry.expiresAt))
					: Date.now() + fallbackFreshnessMs(kind),
				accessedAt: Date.now(),
				failure: null,
			}),
		);
		this.storage(() =>
			this.store.prune(metadataDefaults.searchKeys, metadataDefaults.snapshots),
		);
		return result;
	}
	private summaryWithArtwork(work: Source.WorkSummary): WorkSummary {
		const data = projectSummary(
			work,
			this.identities.referenceForExternal(work.reference),
		);
		if (data.coverUrl)
			data.coverUrl = `/api/metadata/${data.reference.id}/artwork/cover/image`;
		return data;
	}
	private detailsWithArtwork(work: Source.WorkDetails): WorkDetails {
		const data = {
			...projectDetails(
				work,
				this.identities.referenceForExternal(work.reference),
			),
			...this.summaryWithArtwork(work),
		};
		if (data.bannerUrl)
			data.bannerUrl = `/api/metadata/${data.reference.id}/artwork/banner/image`;
		return data;
	}
	/** Project retained evidence as well as live reads; provenance never crosses this boundary. */
	private project(snapshot: Source.MetadataSnapshot): MetadataSnapshot {
		switch (snapshot.kind) {
			case "search":
				return {
					kind: "search",
					...projectEnvelope(snapshot, (data) =>
						projectPage(data, (item) => this.summaryWithArtwork(item)),
					),
				};
			case "detail":
				return {
					kind: "detail",
					...projectEnvelope(snapshot, (data) => this.detailsWithArtwork(data)),
				};
			case "relations":
				return {
					kind: "relations",
					...projectEnvelope(snapshot, (data) =>
						projectPage(data, (item) =>
							"external" in item
								? item
								: { type: item.type, work: this.summaryWithArtwork(item.work) },
						),
					),
				};
			case "airing":
				return {
					kind: "airing",
					...projectEnvelope(snapshot, (data) =>
						projectPage(data, (item) => ({
							...item,
							id: String(item.episode),
						})),
					),
				};
		}
	}
	snapshot(id: string): MetadataSnapshot {
		const entry = this.storage(() => this.store.get(id));
		if (entry?.key.startsWith("project:")) {
			this.store.touch(id, Date.now());
			const document = entry.data as ProjectDocument;
			const states = document.sourceIds.flatMap((sourceId) =>
				this.store.get(sourceId) ? [this.source.snapshot(sourceId)] : [],
			);
			const failure = states.find((state) => state.refreshError)?.refreshError;
			return {
				...document.project,
				stale: document.project.stale || entry.expiresAt <= Date.now(),
				refreshing: states.some((state) => state.refreshing),
				refreshError: failure
					? { ...failure, message: "Metadata refresh failed. Retry shortly." }
					: document.project.refreshError,
			};
		}
		return this.project(this.source.snapshot(id));
	}
}
