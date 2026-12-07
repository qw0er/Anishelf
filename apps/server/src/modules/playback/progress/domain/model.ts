import type { FileInfo } from "../../../resources/public.js";

export type {
	RegisteredSource,
	ResolvedSource,
	SourceIdentity,
} from "../../../resources/public.js";

import type { RegisteredSource } from "../../../resources/public.js";

/** Durable business progress, independent of the database schema. */
export interface PlaybackProgress {
	completed?: boolean;
	sourceId: string;
	positionMs: number;
	durationMs: number | null;
	lastViewedAtMs: number | null;
	generation: number;
	lastSequence: number;
}

export interface PlaybackProgressUpdate {
	completed?: boolean;
	observation?: { id: string; context: string };
	sourceId: string;
	generation: number;
	sequence: number;
	positionMs: number;
	durationMs: number | null;
}

export type SavePlaybackProgressResult =
	| { status: "saved" | "duplicate"; progress: PlaybackProgress }
	| { status: "stale" };

export interface HistoryCandidate {
	source: RegisteredSource;
	progress: PlaybackProgress;
}

/** Application result, projected into public JSON by the HTTP presenter. */
export interface PlaybackSession {
	token: string;
	sourceVersion: string;
	file: FileInfo;
	progress: PlaybackProgress;
}

export interface SavePlaybackProgress {
	normalPlayedMs?: number;
	naturalEnd?: boolean;
	token: string;
	generation: number;
	sourceVersion: string;
	sequence: number;
	positionMs: number;
	durationMs: number | null;
}

export interface HistoryAnimeInfo {
	workId: string;
	workTitle: string;
	coverUrl: string | null;
	episodeId: string;
	kind: "regular" | "special" | "movie";
	number: string;
	label: string;
}

export interface HistoryItem {
	file: FileInfo;
	progress: PlaybackProgress;
	anime?: HistoryAnimeInfo | null;
}

export interface HistoryCursor {
	viewedAtMs: number;
	sourceId: string;
}

export interface HistoryResult {
	availability: "unknown" | "checked";
	items: HistoryItem[];
	nextCursor?: string;
}

export interface PlaybackResumeTarget {
	fileId: string;
	sourceVersion: string;
	positionMs: number;
}
