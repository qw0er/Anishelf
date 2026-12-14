import { Type } from "typebox";
import { CatalogListQuerySchema } from "./anime-catalog.ts";
import {
	TrackingListEnvelopeSchema,
	ViewingStateSchema,
	ViewingStatusSchema,
} from "./tracking-list.ts";

const text = Type.Union([Type.String(), Type.Null()]);
const integer = Type.Union([Type.Integer(), Type.Null()]);
const playback = Type.Union([
	Type.Object({
		episodeId: Type.String(),
		episodeNumber: Type.String(),
		versionCount: Type.Integer(),
		fileId: text,
		sourceVersion: text,
	}),
	Type.Null(),
]);
export const AnimeLibraryQuerySchema = Type.Object(
	{
		...CatalogListQuerySchema.properties,
		sort: Type.Optional(
			Type.Union([
				Type.Literal("title"),
				Type.Literal("recent"),
				Type.Literal("updated"),
				Type.Literal("unwatched"),
			]),
		),
		scope: Type.Optional(
			Type.Union([Type.Literal("local"), Type.Literal("all")]),
		),
		viewingStatus: Type.Optional(
			Type.Union([ViewingStatusSchema, Type.Literal("untracked")]),
		),
		generation: Type.Optional(Type.String({ format: "uuid" })),
		scheduleStart: Type.Optional(Type.String({ pattern: "^[0-9]{13}$" })),
		scheduleEnd: Type.Optional(Type.String({ pattern: "^[0-9]{13}$" })),
		schedule: Type.Optional(Type.Literal("true")),
		includeTracking: Type.Optional(
			Type.Union([Type.Literal("true"), Type.Literal("false")]),
		),
	},
	{ additionalProperties: false },
);
export const AnimeLibrarySchema = Type.Object({
	scheduleSupported: Type.Optional(Type.Boolean()),
	scheduleRefreshing: Type.Optional(Type.Boolean()),
	scheduleFailed: Type.Optional(Type.Boolean()),
	scheduleFetchedAt: Type.Optional(Type.Integer()),
	titlesRefreshing: Type.Optional(Type.Boolean()),
	items: Type.Array(
		Type.Object({
			id: Type.String(),
			localWorkId: text,
			reference: Type.Object({
				provider: Type.String(),
				mediaType: Type.Literal("anime"),
				id: Type.String(),
			}),
			broadcasts: Type.Optional(
				Type.Array(
					Type.Object({
						episode: Type.Integer(),
						airingAt: Type.Integer(),
						fetchedAt: Type.Integer(),
						nextPlayback: playback,
					}),
				),
			),
			airing: Type.Optional(
				Type.Object({
					episode: Type.Integer(),
					airingAt: Type.Integer(),
					fetchedAt: Type.Integer(),
				}),
			),
			displayTitle: Type.String(),
			format: text,
			year: integer,
			episodeCount: integer,
			airedEpisodeCount: integer,
			updatedAt: Type.Integer(),
			availableEpisodes: Type.Integer(),
			availableUnwatchedEpisodes: Type.Optional(integer),
			availableRegularEpisodes: Type.Integer(),
			metadataStale: Type.Boolean(),
			coverUrl: text,
			viewingAvailability: Type.Union([
				Type.Literal("unknown"),
				Type.Literal("unsupported"),
				Type.Literal("tracked"),
				Type.Literal("untracked"),
			]),
			viewing: Type.Union([ViewingStateSchema, Type.Null()]),
			nextPlayback: playback,
			resumePlayback: Type.Optional(
				Type.Object({
					episodeId: Type.String(),
					episodeLabel: Type.String(),
					episodeNumber: text,
					fileId: Type.String(),
					sourceVersion: Type.String(),
					positionMs: Type.Integer({ minimum: 1 }),
				}),
			),
		}),
	),
	page: Type.Integer(),
	perPage: Type.Integer(),
	total: Type.Integer({ minimum: 0 }),
	hasNextPage: Type.Boolean(),
	localState: Type.Union([
		Type.Literal("available"),
		Type.Literal("unavailable"),
	]),
	tracking: Type.Union([TrackingListEnvelopeSchema, Type.Null()]),
});
