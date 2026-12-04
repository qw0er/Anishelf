import { Type } from "typebox";
import {
	NonnegativeIntegerSchema,
	PositiveIntegerSchema,
	ResourceIdSchema,
} from "./common.ts";
import { FileDtoSchema } from "./library.ts";
import { FilePlaybackResourceSchema } from "./media.ts";

export const PlaybackTokenSchema = Type.String({
	minLength: 36,
	maxLength: 36,
	pattern: "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
});
export const PlaybackTokenParamsSchema = Type.Object(
	{ token: PlaybackTokenSchema },
	{ additionalProperties: false },
);
export const SourceVersionSchema = Type.String({
	minLength: 1,
	maxLength: 128,
	pattern: "^[A-Za-z0-9_-]+$",
});
const durationSchema = Type.Union([PositiveIntegerSchema, Type.Null()]);
export const PlaybackProgressDtoSchema = Type.Object(
	{
		positionMs: NonnegativeIntegerSchema,
		durationMs: durationSchema,
		lastViewedAtMs: Type.Union([NonnegativeIntegerSchema, Type.Null()]),
		generation: PositiveIntegerSchema,
		lastSequence: NonnegativeIntegerSchema,
	},
	{ additionalProperties: false },
);
export const OpenPlaybackRequestSchema = Type.Object(
	{ fileId: ResourceIdSchema },
	{ additionalProperties: false },
);

const DirectPlaybackPlanSchema = Type.Object(
	{ mode: Type.Literal("direct"), resource: FilePlaybackResourceSchema },
	{ additionalProperties: false },
);
/** Resource references only. Waiting is represented by selection.pending and a blocked plan. */
export const PlaybackPlanSchema = Type.Union([
	DirectPlaybackPlanSchema,
	Type.Object(
		{
			mode: Type.Literal("prepared"),
			artifactId: ResourceIdSchema,
			resource: FilePlaybackResourceSchema,
		},
		{ additionalProperties: false },
	),
	Type.Object(
		{ mode: Type.Literal("blocked"), reason: Type.String({ minLength: 1 }) },
		{ additionalProperties: false },
	),
]);
export const PlaybackSessionResponseSchema = Type.Object(
	{
		token: PlaybackTokenSchema,
		sourceVersion: SourceVersionSchema,
		file: FileDtoSchema,
		progress: PlaybackProgressDtoSchema,
	},
	{ additionalProperties: false },
);
export const SavePlaybackProgressRequestSchema = Type.Object(
	{
		generation: PositiveIntegerSchema,
		sourceVersion: SourceVersionSchema,
		sequence: PositiveIntegerSchema,
		normalPlayedMs: Type.Optional(NonnegativeIntegerSchema),
		naturalEnd: Type.Optional(Type.Boolean()),
		positionMs: NonnegativeIntegerSchema,
		durationMs: durationSchema,
	},
	{ additionalProperties: false },
);
export const SavePlaybackProgressResponseSchema = Type.Object(
	{
		status: Type.Union([Type.Literal("saved"), Type.Literal("duplicate")]),
		progress: PlaybackProgressDtoSchema,
	},
	{ additionalProperties: false },
);
export const HistoryQuerySchema = Type.Object(
	{ limit: Type.Optional(Type.String({ pattern: "^[1-9][0-9]*$" })) },
	{ additionalProperties: false },
);
export const HistoryAnimeDtoSchema = Type.Object(
	{
		workId: Type.String({ minLength: 1 }),
		workTitle: Type.String({ minLength: 1 }),
		coverUrl: Type.Union([Type.String({ minLength: 1 }), Type.Null()]),
		episodeId: Type.String({ minLength: 1 }),
		kind: Type.Union([
			Type.Literal("regular"),
			Type.Literal("special"),
			Type.Literal("movie"),
		]),
		number: Type.String({ minLength: 1 }),
		label: Type.String({ minLength: 1 }),
	},
	{ additionalProperties: false },
);
export const HistoryResponseSchema = Type.Object(
	{
		availability: Type.Union([
			Type.Literal("unknown"),
			Type.Literal("checked"),
		]),
		items: Type.Array(
			Type.Object(
				{
					file: FileDtoSchema,
					progress: PlaybackProgressDtoSchema,
					anime: Type.Optional(
						Type.Union([HistoryAnimeDtoSchema, Type.Null()]),
					),
				},
				{ additionalProperties: false },
			),
		),
	},
	{ additionalProperties: false },
);
