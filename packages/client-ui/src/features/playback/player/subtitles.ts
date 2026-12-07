import { readNetworkBlob } from "@anishelf/client-core/connection";
import { subtitleConstraints } from "@anishelf/contracts/defaults";
import type { MediaTimeline } from "@anishelf/contracts/media";
import type { ExternalSubtitleTrack } from "libmedia-react-player";
import { getClientRuntime } from "../../../shared/api/connection.js";
import { discoverSubtitles } from "../../media/public.js";
import { playbackPolicy } from "./policy.js";

/** Load a stable collection for one asset before starting the player. */
export async function prepareExternalSubtitles(
	fileId: string,
	sourceVersion: string,
	timeline: MediaTimeline,
	lifetime: AbortSignal,
): Promise<readonly ExternalSubtitleTrack[]> {
	const signal = AbortSignal.any([
		lifetime,
		AbortSignal.timeout(playbackPolicy.requestTimeoutMs),
	]);
	try {
		const discovered = await discoverSubtitles(fileId, { signal });
		if (discovered.sourceVersion !== sourceVersion) return [];
		const tracks = await Promise.all(
			discovered.tracks.map(
				async (track): Promise<ExternalSubtitleTrack | null> => {
					const format = track.format;
					if (track.origin !== "external" || !format) return null;
					try {
						const query = new URLSearchParams({
							sourceVersion,
							subtitleVersion: track.sourceVersion,
						});
						const content = await readNetworkBlob(
							(signal) =>
								getClientRuntime().connection.fetchResource(
									`/api/files/${encodeURIComponent(fileId)}/subtitles/${encodeURIComponent(track.id)}/content?${query}`,
									{ signal },
								),
							{ lifetime, maximumBytes: subtitleConstraints.maximumBytes },
						);
						lifetime.throwIfAborted();
						const options = {
							id: track.id,
							content,
							label: track.label ?? track.name,
							...(track.language ? { language: track.language } : {}),
							offsetMs: timeline.mediaOriginMs - timeline.sourceOriginMs,
						};
						return format === "ass" || format === "ssa"
							? { ...options, format, renderer: "styled" }
							: { ...options, format };
					} catch (error) {
						if (!lifetime.aborted)
							console.warn("[playback] Could not read a subtitle sidecar.", {
								fileId,
								trackId: track.id,
								timeout:
									error instanceof Error && error.name === "TimeoutError",
							});
						return null;
					}
				},
			),
		);
		return tracks.filter((track) => track !== null);
	} catch {
		if (!lifetime.aborted)
			console.warn("[playback] Could not discover subtitle sidecars.", {
				fileId,
				timeout: signal.aborted,
			});
		return [];
	}
}
