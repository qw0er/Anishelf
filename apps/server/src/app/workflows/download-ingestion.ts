import { createHash } from "node:crypto";
import { basename } from "node:path";
import {
	type ExtractionEvidence,
	type ReleaseParser,
	releaseFilenameMatchesEpisode,
} from "@anishelf/anime-identification";
import { workReference } from "@anishelf/contracts/references";
import type {
	AcceptedAcquisitionTarget,
	AcquisitionCommitGuard,
	AcquisitionProvenance,
	AnimeCatalogApi,
	CatalogMetadata,
} from "../../modules/catalog/public.js";
import type { IdentityReader } from "../../modules/identity/public.js";
import type {
	ResourceAccessApi,
	SourceIdentity,
} from "../../modules/resources/public.js";
import { DomainError } from "../../shared/errors.js";

export class AcquisitionIngestion {
	constructor(
		private readonly metadata: Pick<
			CatalogMetadata,
			"current" | "get" | "snapshot" | "retain" | "release"
		>,
		private readonly identities: IdentityReader,
		private readonly parser: ReleaseParser,
		private readonly catalog: Pick<
			AnimeCatalogApi,
			"reviewAcquisition" | "associateAcquisition"
		>,
		private readonly sources: Pick<ResourceAccessApi, "resolveSource">,
	) {}
	async captureTarget(
		key: string,
		episode: number,
		signal: AbortSignal,
	): Promise<AcceptedAcquisitionTarget> {
		signal.throwIfAborted();
		const reference = this.identities.referenceForExternal(workReference(key));
		const metadata =
			this.metadata.current(reference) ??
			(await this.metadata.get(reference, { signal }));
		signal.throwIfAborted();
		if (!Number.isSafeInteger(episode) || episode < 1 || episode > 10000)
			throw new DomainError(
				"INVALID_REQUEST",
				"Invalid accepted acquisition episode.",
			);
		return {
			workKey: key,
			reference: metadata.data.reference,
			episode,
			snapshotId: metadata.snapshotId,
		};
	}
	retainTarget(target: AcceptedAcquisitionTarget, intentId: string) {
		const metadata = this.metadata.snapshot(target.snapshotId);
		if (
			metadata.kind !== "detail" ||
			metadata.data.reference.id !== target.reference.id
		)
			throw new DomainError(
				"ACQUISITION_CONFLICT",
				"Accepted target metadata is unavailable.",
			);
		this.metadata.retain(target.snapshotId, `acquisition-target:${intentId}`);
	}
	releaseTarget(target: AcceptedAcquisitionTarget, intentId: string) {
		this.metadata.release(target.snapshotId, `acquisition-target:${intentId}`);
	}
	reviewAcquisition(
		identity: SourceIdentity,
		target: AcceptedAcquisitionTarget,
	) {
		return this.catalog.reviewAcquisition(identity, target);
	}
	async ingest(
		key: string,
		episode: number,
		identity: SourceIdentity,
		signal: AbortSignal,
		provenance?: AcquisitionProvenance,
		guard?: AcquisitionCommitGuard,
	): Promise<"available" | "review"> {
		signal.throwIfAborted();
		const target =
			provenance?.target ?? (await this.captureTarget(key, episode, signal));
		if (target.workKey !== key || target.episode !== episode)
			throw new DomainError(
				"ACQUISITION_CONFLICT",
				"Accepted download target changed.",
			);
		const current = await this.sources.resolveSource(
			identity.fileId,
			identity.sourceVersion,
		);
		signal.throwIfAborted();
		if (
			current.identity.scopeId !== identity.scopeId ||
			current.identity.relativePath !== identity.relativePath
		)
			throw new DomainError(
				"ACQUISITION_CONFLICT",
				"The downloaded source changed.",
			);
		let evidence: ExtractionEvidence;
		try {
			evidence = this.parser.extractRelease(basename(identity.relativePath));
		} catch {
			evidence = {
				parser: "acquisition",
				parserVersion: "1",
				normalizationVersion: "1",
				contextFingerprint: "accepted-target",
				originalName: basename(identity.relativePath),
				relativePath: identity.relativePath,
				inputs: [],
				titles: [],
				years: [],
				seasons: [],
				parts: [],
				rawEpisodes: [],
				numbering: "unknown",
				contentKind: "unknown",
			};
		}
		evidence.relativePath = identity.relativePath;
		const metadata = this.metadata.snapshot(target.snapshotId);
		const filenameMatches =
			metadata.kind === "detail" &&
			releaseFilenameMatchesEpisode(
				evidence,
				metadata.data.titles.map(({ value }) => value),
				episode,
			);
		const warnings = [
			...new Set([
				...(provenance?.warnings ?? []),
				...(filenameMatches ? [] : ["filename_target_unconfirmed"]),
			]),
		];
		const receipt: AcquisitionProvenance = provenance
			? { ...provenance, warnings }
			: {
					intentId: createHash("sha256")
						.update(JSON.stringify([identity, key, episode]))
						.digest("hex"),
					candidateId: "legacy",
					title: "",
					hash: "",
					transfer: null,
					target,
					warnings,
				};
		return this.catalog.associateAcquisition(
			{
				source: identity,
				evidence,
				status: "unresolved",
				metadataStatus: "not-configured",
				proposals: [],
				unresolved: [],
			},
			receipt,
			signal,
			guard,
		);
	}
}
