import type {
	AcceptedAcquisitionTarget,
	AcquisitionCommitGuard,
	AcquisitionProvenance,
	AcquisitionReview,
} from "../../catalog/public.js";
import type { SourceIdentity } from "../../resources/public.js";
import type { DownloadContent } from "../sources/public.js";
import type {
	TorrentClient,
	TorrentFile,
	TorrentTask,
} from "../torrent-clients/public.js";
import type {
	DownloadDestination,
	DownloadFileObservation,
	DownloadIntent,
	EpisodeFilePlan,
	FileSelectionReservation,
	ManagedFileSelection,
	PendingFileSelection,
	PlannedDownloadFile,
	VerifiedDownloadFiles,
} from "./domain/model.js";

export interface DownloadStore {
	transaction<T>(operation: () => T): T;
	destination(): DownloadDestination | null;
	saveDestination(value: DownloadDestination): void;
	directory(workKey: string): string | null;
	saveDirectory(workKey: string, directory: string): void;
	summary(workKey: string): {
		total: number;
		active: number;
		attention: number;
	};
	activity(
		workKey: string,
		page: number,
		pageSize: number,
	): {
		items: DownloadIntent[];
		total: number;
		active: number;
		attention: number;
		candidateIds: string[];
	};
	lockedCandidates(workKey: string): string[];
	attemptedCandidate(
		workKey: string,
		candidateId: string,
		snapshotId?: string,
	): boolean;
	declinedFile(
		workKey: string,
		episode: number,
		hash: string,
		videoIndex: number,
	): boolean;
	reservedEpisodes(workKey: string): ReadonlySet<number>;
	reservedEpisode(workKey: string, episode: number): boolean;
	episodeIntent(workKey: string, episode: number): DownloadIntent | null;
	episodeCommand(commandId: string): DownloadIntent | null;
	episodeCommandFingerprint(commandId: string): string | null;
	saveEpisodeCommand(
		commandId: string,
		requestId: string,
		fingerprint?: string,
	): void;
	manualEpisodeSource(requestId: string): DownloadContent | null;
	manualEpisodePlan(requestId: string): EpisodeFilePlan | null;
	saveManualEpisode(
		requestId: string,
		source: DownloadContent,
		plan: EpisodeFilePlan,
		sourceRequestId?: string,
	): void;
	hashOwner(hash: string, generation: string, exceptId: string): boolean;
	discoveringEpisodes(workKey: string): DownloadIntent[];
	workBatch(afterId: string, limit: number, now: number): DownloadIntent[];
	hasActive(): boolean;
	intent(id: string): DownloadIntent | null;
	reserve(value: DownloadIntent): boolean;
	ownedFileSelection(
		hash: string,
		generation: string,
	): ManagedFileSelection | null;
	sharedFileTransfer(id: string): boolean;
	fileSelection(id: string): ManagedFileSelection | null;
	episodeFileSelection(
		requestId: string,
		transferId: string,
	): {
		videoIndex: number;
		subtitleIndices: number[];
		files: PlannedDownloadFile[];
	} | null;
	planFileSelection(
		value: DownloadIntent,
		plan: EpisodeFilePlan,
		expectedRevision: string,
		additional?: readonly FileSelectionReservation[],
	): "planned" | "busy" | "incompatible";
	updateFileSelection(input: {
		transferId: string;
		revision: string;
		pending?: PendingFileSelection | null;
		observed?: readonly DownloadFileObservation[];
		task?: TorrentTask;
		observedAt?: number;
		fileProgress?: readonly { index: number; progress: number }[];
		cancel?: boolean;
		release?: boolean;
	}): boolean;
	saveIntent(value: DownloadIntent, files?: VerifiedDownloadFiles): boolean;
	prune(before: number, onPruned?: (item: DownloadIntent) => void): void;
}
export interface TorrentReader {
	read(reference: string, signal: AbortSignal): Promise<DownloadContent>;
	isCurrent(reference: string): boolean;
}

export interface SubmissionAdmission {
	authorize(
		execution: {
			current: DownloadIntent;
			save(value: DownloadIntent): DownloadIntent;
		},
		client: TorrentClient,
		snapshot: TorrentTask[],
		selection?: EpisodeFilePlan,
		additional?: readonly { item: DownloadIntent; plan: EpisodeFilePlan }[],
	): Promise<{ subscriptionRevision: string | null } | null>;
}

export interface SelectedFileAdmission extends SubmissionAdmission {
	/** Synchronous fence after the last remote read. */
	current(item: DownloadIntent): boolean;
}
export interface CompletedDownload {
	task: TorrentTask;
	files: TorrentFile[];
	manifest?: {
		video: TorrentFile;
		sidecars: readonly TorrentFile[];
		isCurrent(): boolean;
	};
	verify(): Promise<boolean>;
}

export interface DownloadIngestion {
	captureTarget?(
		key: string,
		episode: number,
		signal: AbortSignal,
	): Promise<AcceptedAcquisitionTarget>;
	retainTarget?(target: AcceptedAcquisitionTarget, intentId: string): void;
	releaseTarget?(target: AcceptedAcquisitionTarget, intentId: string): void;
	reviewAcquisition?(
		identity: SourceIdentity,
		target: AcceptedAcquisitionTarget,
	): Promise<AcquisitionReview | null>;
	ingest(
		key: string,
		episode: number,
		identity: SourceIdentity,
		signal: AbortSignal,
		provenance?: AcquisitionProvenance,
		guard?: AcquisitionCommitGuard,
	): Promise<"available" | "review">;
}
