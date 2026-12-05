import type { Logger } from "pino";
import { DomainError } from "../../../../shared/errors.js";
import type { MediaAsset } from "../../../media/public.js";
import type { PlaybackAssets } from "../ports.js";
import type {
	PlaybackOptionsRequest,
	PlaybackOptionsResponse,
	PlaybackSelection,
	PlaybackSelectionApi,
	PlaybackSelectionRequest,
} from "../public.js";

function mapAudio(
	asset: MediaAsset,
	sourceIndex: number | null,
): PlaybackOptionsResponse["assets"][number]["audio"] {
	const position = asset.audioTracks.findIndex(
		(track) => track.sourceStreamIndex === sourceIndex,
	);
	const track = asset.audioTracks[position];
	if (!track) return null;
	return {
		position,
		streamIndex: track.stream.index,
		sourceStreamIndex: track.sourceStreamIndex,
	};
}

/** Bind an explicit version or choose from published assets using server-side facts. */
export class PlaybackSelectionApplication implements PlaybackSelectionApi {
	constructor(
		private readonly options: { assets: PlaybackAssets; logger: Logger },
	) {}
	async inspect(
		input: PlaybackOptionsRequest,
	): Promise<PlaybackOptionsResponse> {
		const catalog = await this.options.assets.list(
			input.fileId,
			input.sourceVersion,
		);
		const audio =
			input.audioStreamIndex === undefined
				? catalog.source.defaultAudioStreamIndex
				: input.audioStreamIndex;
		if (
			audio !== null &&
			catalog.source.audioTracks.length &&
			!catalog.source.audioTracks.some((t) => t.index === audio)
		)
			throw new DomainError(
				"INVALID_REQUEST",
				"The requested source audio track is unavailable.",
			);
		return {
			source: catalog.source,
			resolvedAudioStreamIndex: audio,
			assets: catalog.assets.map((asset) => ({
				asset,
				audio: mapAudio(asset, audio),
			})),
		};
	}
	async select(input: PlaybackSelectionRequest): Promise<PlaybackSelection> {
		const inspected = await this.inspect(input);
		const useDefaultAudio =
			!input.assetId && input.audioStreamIndex === undefined;
		const choices = inspected.assets.map((item) => {
			const { asset } = item;
			if (useDefaultAudio && asset.kind === "prepared" && !item.audio) {
				const defaultTrack = asset.audioTracks.find(
					(track) => track.stream.index === asset.defaultAudioStreamIndex,
				);
				return {
					asset,
					audio: mapAudio(asset, defaultTrack?.sourceStreamIndex ?? null),
					unavailableReason: null,
				};
			}
			const missingAudio =
				inspected.resolvedAudioStreamIndex !== null &&
				!item.audio &&
				asset.inspection !== "unavailable";
			return {
				...item,
				unavailableReason: missingAudio ? "audio-track-missing" : null,
			};
		});
		const selected = input.assetId
			? choices.find((choice) => choice.asset.id === input.assetId)
			: (choices.find(
					(choice) =>
						choice.asset.kind === "prepared" && !choice.unavailableReason,
				) ?? choices.find((choice) => choice.asset.kind === "original"));
		const active = selected?.unavailableReason === null ? selected : null;
		const reason = active
			? null
			: (selected?.unavailableReason ?? "asset-unavailable");
		this.options.logger.info(
			{
				event: "playback.asset_selected",
				fileId: input.fileId,
				assetId: active?.asset.id,
				assetKind: active?.asset.kind,
				selection: input.assetId ? "explicit" : "default",
				reason,
			},
			"Playback resource resolved.",
		);
		return {
			source: inspected.source,
			resolvedAudioStreamIndex:
				useDefaultAudio && active?.asset.kind === "prepared"
					? (active.audio?.sourceStreamIndex ?? null)
					: inspected.resolvedAudioStreamIndex,
			choices,
			active,
			reason,
		};
	}
}
