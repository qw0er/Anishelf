import type {
	HistoryResponse,
	PlaybackProgressDto,
	PlaybackSessionResponse,
} from "@anishelf/contracts/http";
import { fileDto } from "../../../../transport/presenters/file.js";
import type {
	HistoryResult,
	PlaybackProgress,
	PlaybackSession,
} from "../public.js";

export function playbackProgressDto(
	progress: PlaybackProgress,
): PlaybackProgressDto {
	return {
		...(progress.completed === undefined
			? {}
			: { completed: progress.completed }),
		positionMs: progress.positionMs,
		durationMs: progress.durationMs,
		lastViewedAtMs: progress.lastViewedAtMs,
		generation: progress.generation,
		lastSequence: progress.lastSequence,
	};
}

export function playbackSessionResponse(
	session: PlaybackSession,
): PlaybackSessionResponse {
	return {
		token: session.token,
		sourceVersion: session.sourceVersion,
		file: fileDto(session.file),
		progress: playbackProgressDto(session.progress),
	};
}

export function historyResponse(result: HistoryResult): HistoryResponse {
	return {
		availability: result.availability,
		...(result.nextCursor ? { nextCursor: result.nextCursor } : {}),
		items: result.items.map((item) => ({
			file: fileDto(item.file),
			progress: playbackProgressDto(item.progress),
			...(item.anime ? { anime: { ...item.anime } } : {}),
		})),
	};
}
