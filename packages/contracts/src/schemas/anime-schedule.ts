import { Type } from "typebox";
import { EpisodePlaybackSchema } from "./episode-playback.ts";
import { TrackingListEnvelopeSchema } from "./tracking-list.ts";

const timestamp = Type.String({ pattern: "^[0-9]{13}$" });
export const AnimeScheduleQuerySchema = Type.Object(
	{
		generation: Type.String({ format: "uuid" }),
		scheduleStart: timestamp,
		scheduleEnd: timestamp,
		timeZone: Type.String({ minLength: 1, maxLength: 100 }),
	},
	{ additionalProperties: false },
);
const text = Type.Union([Type.String(), Type.Null()]);
export const AnimeScheduleSchema = Type.Object({
	start: Type.Integer(),
	end: Type.Integer(),
	tracking: TrackingListEnvelopeSchema,
	activeCount: Type.Integer(),
	scheduleSupported: Type.Boolean(),
	scheduleRefreshing: Type.Boolean(),
	scheduleFailed: Type.Boolean(),
	scheduleFetchedAt: Type.Optional(Type.Integer()),
	failedProviders: Type.Array(Type.String()),
	works: Type.Record(
		Type.String(),
		Type.Object({
			id: Type.String(),
			localWorkId: text,
			reference: Type.Object({
				provider: Type.String(),
				mediaType: Type.Literal("anime"),
				id: Type.String(),
			}),
			displayTitle: Type.String(),
			coverUrl: text,
			progress: Type.Integer(),
		}),
	),
	rows: Type.Array(
		Type.Object({
			workKey: Type.String(),
			sourceEpisode: Type.Integer(),
			episode: Type.Integer(),
			airingAt: Type.Integer(),
			fetchedAt: Type.Integer(),
			confirmed: Type.Boolean(),
			nextPlayback: EpisodePlaybackSchema,
		}),
	),
});
