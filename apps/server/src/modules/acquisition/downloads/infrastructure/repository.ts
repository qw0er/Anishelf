import {
	and,
	asc,
	desc,
	eq,
	gt,
	inArray,
	lt,
	lte,
	ne,
	notInArray,
	or,
	sql,
} from "drizzle-orm";
import { LRUCache } from "lru-cache";
import type { Store } from "../../../../platform/database/store.js";
import {
	type DownloadDestination,
	type DownloadIntent,
	isCanonicalDownloadHash,
	keepsEpisodeClaim,
	type VerifiedDownloadFiles,
} from "../domain/model.js";
import type { DownloadStore } from "../ports.js";
import { FileSelectionRecords } from "./file-selection.js";
import {
	readAcquisitionDestination,
	readDownloadRequest,
	writeAcquisitionDestination,
	writeDownloadRequest,
} from "./records.js";
import {
	acquisitionEpisodeClaims as claims,
	acquisitionDestination as destination,
	acquisitionDirectories as directories,
	acquisitionTransferFiles as files,
	acquisitionManualEpisodeSources as manualSources,
	acquisitionRequests as requests,
	acquisitionTransferFileTargets as targets,
	acquisitionTransfers as transfers,
} from "./schema.js";

const terminalStates: DownloadIntent["state"][] = [
	"available",
	"missing",
	"blocked",
];
const commandCachePolicy = { max: 2_000, ttl: 10 * 60_000 };

export class DownloadRepository implements DownloadStore {
	private readonly commands = new LRUCache<
		string,
		{ requestId: string; fingerprint: string | null }
	>(commandCachePolicy);
	readonly declinedFile: DownloadStore["declinedFile"];
	readonly fileSelection: DownloadStore["fileSelection"];
	readonly ownedFileSelection: DownloadStore["ownedFileSelection"];
	readonly episodeFileSelection: DownloadStore["episodeFileSelection"];
	readonly planFileSelection: DownloadStore["planFileSelection"];
	readonly updateFileSelection: DownloadStore["updateFileSelection"];
	constructor(private readonly store: Store) {
		const selections = new FileSelectionRecords(store);
		this.declinedFile = selections.declinedFile.bind(selections);
		this.fileSelection = selections.fileSelection.bind(selections);
		this.ownedFileSelection = selections.ownedFileSelection.bind(selections);
		this.episodeFileSelection =
			selections.episodeFileSelection.bind(selections);
		this.planFileSelection = selections.planFileSelection.bind(selections);
		this.updateFileSelection = selections.updateFileSelection.bind(selections);
	}
	transaction<T>(operation: () => T): T {
		return this.store.transaction(() => operation(), { behavior: "immediate" });
	}
	destination() {
		const row = this.store.select().from(destination).get();
		if (!row) return null;
		const { id: _id, ...value } = readAcquisitionDestination(this.store, row);
		return value;
	}
	saveDestination(data: DownloadDestination) {
		writeAcquisitionDestination(this.store, { ...data, id: "default" });
	}
	directory(workKey: string) {
		return (
			this.store
				.select()
				.from(directories)
				.where(eq(directories.workKey, workKey))
				.get()?.directory ?? null
		);
	}
	saveDirectory(workKey: string, directory: string) {
		this.store
			.insert(directories)
			.values({ workKey, directory })
			.onConflictDoNothing()
			.run();
	}

	summary(workKey: string) {
		const summary = this.store
			.select({
				total: sql<number>`count(*)`,
				active: sql<number>`coalesce(sum(${requests.state} not in ('available', 'missing', 'blocked')), 0)`,
				attention: sql<number>`coalesce(sum(${requests.error} is not null), 0)`,
			})
			.from(claims)
			.innerJoin(requests, eq(claims.requestId, requests.id))
			.where(eq(claims.workKey, workKey))
			.get();
		return summary ?? { total: 0, active: 0, attention: 0 };
	}

	activity(workKey: string, page: number, pageSize: number) {
		const summary = this.summary(workKey);
		const items = this.project(this.store)
			.where(eq(claims.workKey, workKey))
			.orderBy(
				sql`case when ${requests.error} is not null then 0 when ${requests.state} not in ('available', 'missing', 'blocked') then 1 else 2 end`,
				desc(requests.createdAt),
				asc(requests.id),
			)
			.limit(pageSize)
			.offset((page - 1) * pageSize)
			.all()
			.map(readDownloadRequest);
		const candidateIds = this.store
			.select({ id: requests.candidateId })
			.from(claims)
			.innerJoin(requests, eq(claims.requestId, requests.id))
			.where(eq(claims.workKey, workKey))
			.all()
			.map((row) => row.id);
		return { items, ...summary, candidateIds };
	}
	sharedFileTransfer(id: string) {
		return (
			this.store
				.select({ id: claims.id })
				.from(claims)
				.where(eq(claims.transferId, id))
				.limit(2)
				.all().length > 1
		);
	}

	lockedCandidates(workKey: string) {
		return this.store
			.select({ id: requests.candidateId })
			.from(claims)
			.innerJoin(requests, eq(claims.requestId, requests.id))
			.where(and(eq(claims.workKey, workKey), eq(claims.live, true)))
			.orderBy(asc(requests.candidateId))
			.all()
			.map((row) => row.id);
	}
	attemptedCandidate(
		workKey: string,
		candidateId: string,
		snapshotId?: string,
	) {
		const history = this.store
			.select({ error: requests.error, target: claims.acceptedTarget })
			.from(claims)
			.innerJoin(requests, eq(claims.requestId, requests.id))
			.where(
				and(eq(claims.workKey, workKey), eq(requests.candidateId, candidateId)),
			)
			.all();
		return history.some(
			({ error, target }) =>
				!snapshotId ||
				(target?.snapshotId === snapshotId &&
					![
						"acquisition_configuration_changed",
						"selection_changed",
						"source_changed",
						"already_available",
						"destination_changed",
					].includes(error ?? "")),
		);
	}
	episodeIntent(workKey: string, episode: number) {
		const row = this.project(this.store)
			.where(
				and(
					eq(claims.workKey, workKey),
					eq(claims.episode, episode),
					eq(claims.live, true),
				),
			)
			.get();
		return row ? readDownloadRequest(row) : null;
	}
	reservedEpisodes(workKey: string) {
		return new Set(
			this.store
				.select({ episode: claims.episode })
				.from(claims)
				.where(and(eq(claims.workKey, workKey), eq(claims.live, true)))
				.all()
				.map(({ episode }) => episode),
		);
	}
	reservedEpisode(workKey: string, episode: number) {
		return Boolean(
			this.store
				.select({ id: claims.id })
				.from(claims)
				.where(
					and(
						eq(claims.workKey, workKey),
						eq(claims.episode, episode),
						eq(claims.live, true),
					),
				)
				.get(),
		);
	}
	episodeCommand(commandId: string) {
		const receipt = this.commands.get(commandId);
		if (!receipt) return null;
		return this.intent(receipt.requestId);
	}
	episodeCommandFingerprint(commandId: string) {
		return this.commands.get(commandId)?.fingerprint ?? null;
	}
	saveEpisodeCommand(
		commandId: string,
		requestId: string,
		fingerprint?: string,
	) {
		this.commands.set(commandId, {
			requestId,
			fingerprint: fingerprint ?? null,
		});
	}
	manualEpisodeSource(requestId: string) {
		const plan = this.savedManualPlan(requestId);
		if (!plan) return null;
		const sourceId =
			"sourceRequestId" in plan ? plan.sourceRequestId : requestId;
		const row = this.store
			.select({ kind: manualSources.kind, content: manualSources.content })
			.from(manualSources)
			.where(eq(manualSources.requestId, sourceId))
			.get();
		if (!row) return null;
		return row.kind === "magnet"
			? { kind: "magnet" as const, uri: row.content.toString("utf8") }
			: { kind: "bytes" as const, bytes: row.content };
	}
	manualEpisodePlan(requestId: string) {
		const plan = this.savedManualPlan(requestId);
		if (!plan || !("sourceRequestId" in plan)) return plan;
		const source = this.savedManualPlan(plan.sourceRequestId);
		if (!source || !("manifest" in source)) return null;
		return {
			manifest: source.manifest,
			videoIndex: plan.videoIndex,
			subtitleIndices: plan.subtitleIndices,
		};
	}
	private savedManualPlan(requestId: string) {
		return (
			this.store
				.select({ plan: manualSources.plan })
				.from(manualSources)
				.where(eq(manualSources.requestId, requestId))
				.get()?.plan ?? null
		);
	}
	saveManualEpisode(
		...[requestId, source, plan, sourceRequestId]: Parameters<
			DownloadStore["saveManualEpisode"]
		>
	) {
		const shared = sourceRequestId && sourceRequestId !== requestId;
		const content =
			source.kind === "magnet"
				? Buffer.from(source.uri, "utf8")
				: Buffer.from(source.bytes);
		this.store
			.insert(manualSources)
			.values({
				requestId,
				kind: source.kind,
				content: shared ? Buffer.alloc(0) : content,
				plan: shared
					? {
							sourceRequestId,
							videoIndex: plan.videoIndex,
							subtitleIndices: plan.subtitleIndices,
						}
					: plan,
			})
			.run();
	}
	hashOwner(hash: string, generation: string, exceptId: string) {
		return this.hasOtherTransfer(this.store, hash, generation, exceptId);
	}
	discoveringEpisodes(workKey: string) {
		return this.project(this.store)
			.where(
				and(eq(claims.workKey, workKey), eq(requests.state, "discovering")),
			)
			.all()
			.map(readDownloadRequest);
	}
	workBatch(afterId: string, limit: number, now: number) {
		return this.project(this.store)
			.where(
				and(
					gt(requests.id, afterId),
					notInArray(requests.state, terminalStates),
					lte(requests.nextAttemptAt, now),
				),
			)
			.orderBy(asc(requests.id))
			.limit(limit)
			.all()
			.map(readDownloadRequest);
	}
	hasActive() {
		return Boolean(
			this.store
				.select({ id: requests.id })
				.from(requests)
				.where(notInArray(requests.state, terminalStates))
				.limit(1)
				.get(),
		);
	}

	intent(id: string) {
		const row = this.project(this.store).where(eq(requests.id, id)).get();
		return row ? readDownloadRequest(row) : null;
	}
	reserve(data: DownloadIntent) {
		return this.store.transaction(
			(store) => {
				if (
					store
						.select({ id: requests.id })
						.from(requests)
						.where(eq(requests.id, data.id))
						.get() ||
					!this.canWrite(store, data)
				)
					return false;
				writeDownloadRequest(store, data, null);
				return true;
			},
			{ behavior: "immediate" },
		);
	}
	saveIntent(data: DownloadIntent, files?: VerifiedDownloadFiles) {
		return this.store.transaction(
			(store) => {
				const current = this.project(store)
					.where(eq(requests.id, data.id))
					.get();
				if (
					!current ||
					current.claim.workKey !== data.workKey ||
					current.claim.episode !== data.episode ||
					!this.canWrite(
						store,
						data,
						current.transfer?.selectionMode === "files"
							? current.transfer.id
							: undefined,
					)
				)
					return false;
				writeDownloadRequest(store, data, current.transfer, files);
				if (
					data.state === "bound" ||
					data.state === "available" ||
					data.state === "missing"
				)
					this.clearSubmittedManualBlob(store, data.id);
				return true;
			},
			{ behavior: "immediate" },
		);
	}
	private clearSubmittedManualBlob(store: Store, requestId: string) {
		const row = store
			.select({ plan: manualSources.plan })
			.from(manualSources)
			.where(eq(manualSources.requestId, requestId))
			.get();
		if (!row) return;
		const leaderId =
			"sourceRequestId" in row.plan ? row.plan.sourceRequestId : requestId;
		// Keep the binary payload until every request sharing it has moved past submission.
		const pendingUser = store
			.select({ id: requests.id })
			.from(requests)
			.where(
				and(
					notInArray(requests.state, ["bound", "available", "missing"]),
					or(
						eq(requests.id, leaderId),
						sql`EXISTS (
							SELECT 1 FROM acquisition_manual_episode_sources AS member
							WHERE member.request_id = ${requests.id}
								AND json_extract(member.plan, '$.sourceRequestId') = ${leaderId}
						)`,
					),
				),
			)
			.limit(1)
			.get();
		if (pendingUser) return;
		store
			.update(manualSources)
			.set({ content: Buffer.alloc(0) })
			.where(
				and(
					eq(manualSources.requestId, leaderId),
					sql`length(${manualSources.content}) > 0`,
				),
			)
			.run();
	}
	prune(before: number, onPruned?: (item: DownloadIntent) => void) {
		this.store.transaction(
			(store) => {
				const expired = and(
					lt(requests.updatedAt, before),
					inArray(requests.state, ["available", "missing"]),
					ne(requests.source, ""),
				);
				const items = this.project(store).where(expired).all();
				for (const row of items) onPruned?.(readDownloadRequest(row));
				store
					.update(requests)
					.set({ source: "", title: "", error: null })
					.where(expired)
					.run();
				// A completed leader still holds the shared payload until the last member expires.
				store
					.delete(manualSources)
					.where(
						and(
							inArray(
								manualSources.requestId,
								store
									.select({ id: requests.id })
									.from(requests)
									.where(eq(requests.source, "")),
							),
							sql`NOT EXISTS (
      SELECT 1 FROM acquisition_manual_episode_sources AS member
      JOIN acquisition_requests AS owner ON owner.id = member.request_id
      WHERE owner.source <> '' AND json_extract(member.plan, '$.sourceRequestId') = ${manualSources.requestId}
     )`,
						),
					)
					.run();
				this.pruneFinishedRequests(store, before);
			},
			{ behavior: "immediate" },
		);
	}

	private pruneFinishedRequests(store: Store, before: number) {
		const expired = store
			.select({ id: requests.id })
			.from(requests)
			.where(
				and(
					lt(requests.updatedAt, before),
					inArray(requests.state, ["available", "missing"]),
					eq(requests.source, ""),
					sql`NOT EXISTS (
				SELECT 1 FROM acquisition_episode_claims
				WHERE request_id = ${requests.id} AND live = 1
			)`,
					sql`NOT EXISTS (
				SELECT 1 FROM acquisition_manual_episode_sources AS member
				WHERE json_extract(member.plan, '$.sourceRequestId') = ${requests.id}
			)`,
					sql`NOT EXISTS (
				SELECT 1 FROM acquisition_transfers AS transfer
				WHERE transfer.request_id = ${requests.id}
					AND (transfer.pending_selection IS NOT NULL
						OR (${requests.state} <> 'missing' AND coalesce(transfer.progress, 0) < 1)
						OR EXISTS (
							SELECT 1 FROM acquisition_episode_claims AS claim
							WHERE claim.transfer_id = transfer.id AND claim.request_id <> ${requests.id}
						))
			)`,
				),
			)
			.limit(250)
			.all();
		for (const { id } of expired) {
			const ownedTransfers = store
				.select({ id: transfers.id })
				.from(transfers)
				.where(eq(transfers.requestId, id));
			const claimIds = store
				.select({ id: claims.id })
				.from(claims)
				.where(eq(claims.requestId, id));
			const fileIds = store
				.select({ id: files.id })
				.from(files)
				.where(inArray(files.transferId, ownedTransfers));
			store
				.delete(targets)
				.where(
					or(
						inArray(targets.claimId, claimIds),
						inArray(targets.fileId, fileIds),
					),
				)
				.run();
			store.delete(claims).where(eq(claims.requestId, id)).run();
			store
				.delete(files)
				.where(inArray(files.transferId, ownedTransfers))
				.run();
			store.delete(transfers).where(eq(transfers.requestId, id)).run();
			store.delete(manualSources).where(eq(manualSources.requestId, id)).run();
			store.delete(requests).where(eq(requests.id, id)).run();
		}
	}

	private project(store: Store) {
		return store
			.select({ request: requests, claim: claims, transfer: transfers })
			.from(requests)
			.innerJoin(claims, eq(claims.requestId, requests.id))
			.leftJoin(transfers, eq(claims.transferId, transfers.id));
	}
	private canWrite(
		store: Store,
		value: DownloadIntent,
		sharedTransferId?: string,
	) {
		const live = keepsEpisodeClaim(value);
		if (
			live &&
			store
				.select({ id: claims.id })
				.from(claims)
				.where(
					and(
						eq(claims.workKey, value.workKey),
						eq(claims.episode, value.episode),
						eq(claims.live, true),
						ne(claims.id, value.id),
					),
				)
				.get()
		)
			return false;
		return (
			(!live && value.state !== "available") ||
			!this.hasOtherTransfer(
				store,
				value.hash,
				value.destination.connectionGeneration,
				value.id,
				sharedTransferId,
			)
		);
	}
	private hasOtherTransfer(
		store: Store,
		hash: string,
		generation: string,
		exceptId: string,
		sharedTransferId?: string,
	) {
		if (!isCanonicalDownloadHash(hash)) return false;
		return Boolean(
			store
				.select({ id: transfers.id })
				.from(transfers)
				.where(
					and(
						eq(transfers.hash, hash),
						eq(transfers.destinationConnectionGeneration, generation),
						eq(transfers.owned, true),
						ne(transfers.requestId, exceptId),
						sharedTransferId ? ne(transfers.id, sharedTransferId) : undefined,
					),
				)
				.get(),
		);
	}
}
