import { Type } from "typebox";

const revision = Type.String({ minLength: 1, maxLength: 64 });
const nullableString = Type.Union([Type.String(), Type.Null()]);
const nullableNumber = Type.Union([Type.Number(), Type.Null()]);
const workKey = Type.String({ minLength: 1, maxLength: 1024 });
const episode = Type.Integer({ minimum: 1, maximum: 10000 });
const commandId = Type.String({
	pattern:
		"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$",
});
export const maximumAcquisitionTorrentBytes = 10 * 1024 * 1024;
export const maximumAcquisitionTorrentBase64 =
	Math.ceil(maximumAcquisitionTorrentBytes / 3) * 4;
export const DownloadDestinationSchema = Type.Object({
	revision,
	scopeId: Type.String(),
	path: Type.String(),
	connectionGeneration: revision,
	validated: Type.Boolean(),
	visibilityVerified: Type.Boolean(),
});
export const DownloadSettingsSchema = Type.Object({
	destination: Type.Union([DownloadDestinationSchema, Type.Null()]),
	roots: Type.Array(
		Type.Object({ scopeId: Type.String(), name: Type.String() }),
	),
});
export const DownloadSettingsInputSchema = Type.Object(
	{
		revision: Type.Union([revision, Type.Null()]),
		scopeId: Type.String({ minLength: 1, maxLength: 200 }),
		path: Type.String({ minLength: 1, maxLength: 2048 }),
	},
	{ additionalProperties: false },
);
export const DownloadValidationSchema = Type.Object(
	{ revision },
	{ additionalProperties: false },
);
export const DownloadRetrySchema = Type.Object(
	{
		revision,
		commandId: revision,
		kind: Type.Union([Type.Literal("acquisition"), Type.Literal("import")]),
	},
	{ additionalProperties: false },
);
export const EpisodeDownloadRequestSchema = Type.Object(
	{
		workKey,
		episode,
		commandId,
	},
	{ additionalProperties: false },
);
export const EpisodeDownloadResultSchema = Type.Object({
	accepted: Type.Literal(true),
	intentId: Type.String(),
	existing: Type.Boolean(),
});
const selectedEpisodes = Type.Array(episode, {
	minItems: 1,
	maxItems: 10000,
	uniqueItems: true,
});
export const EpisodeBatchRequestSchema = Type.Object(
	{
		workKey,
		episodes: selectedEpisodes,
		commandId,
		retry: Type.Optional(Type.Boolean()),
	},
	{ additionalProperties: false },
);
export const EpisodeBatchResultSchema = Type.Object({
	items: Type.Array(
		Type.Object({
			episode,
			intentId: nullableString,
			existing: Type.Boolean(),
		}),
	),
});
export const ManualEpisodePreviewInputSchema = Type.Object(
	{
		workKey,
		episode,
		task: Type.Optional(
			Type.Object({ id: revision, revision }, { additionalProperties: false }),
		),
		source: Type.Union([
			Type.Object(
				{
					kind: Type.Literal("magnet"),
					uri: Type.String({ minLength: 1, maxLength: 8192 }),
				},
				{ additionalProperties: false },
			),
			Type.Object(
				{
					kind: Type.Literal("torrent"),
					base64: Type.String({
						minLength: 4,
						maxLength: maximumAcquisitionTorrentBase64,
					}),
				},
				{ additionalProperties: false },
			),
		]),
	},
	{ additionalProperties: false },
);
export const ManualEpisodePreviewResultSchema = Type.Union([
	Type.Object({
		code: Type.Null(),
		previewId: commandId,
		expiresAt: Type.Number(),
		workTitle: Type.String(),
		episode,
		videos: Type.Array(
			Type.Object({
				index: Type.Integer({ minimum: 0, maximum: 4095 }),
				path: Type.String(),
				sizeBytes: Type.Number(),
				suggested: Type.Boolean(),
				subtitles: Type.Array(Type.String(), { maxItems: 4096 }),
			}),
			{ maxItems: 4096 },
		),
	}),
	Type.Object({ code: Type.String() }),
]);
export const ManualEpisodeDownloadInputSchema = Type.Object(
	{
		previewId: commandId,
		videoIndex: Type.Integer({ minimum: 0, maximum: 4095 }),
		commandId,
	},
	{ additionalProperties: false },
);
export const ManualBatchPreviewInputSchema = Type.Object(
	{
		workKey,
		episodes: selectedEpisodes,
		source: ManualEpisodePreviewInputSchema.properties.source,
	},
	{ additionalProperties: false },
);
export const ManualBatchPreviewResultSchema = Type.Union([
	Type.Object({
		code: Type.Null(),
		previewId: commandId,
		episodes: selectedEpisodes,
		videos: Type.Array(
			Type.Object({
				...ManualEpisodePreviewResultSchema.anyOf[0].properties.videos.items
					.properties,
				suggestedEpisode: nullableNumber,
			}),
			{ maxItems: 4096 },
		),
	}),
	Type.Object({ code: Type.String() }),
]);
export const ManualBatchDownloadInputSchema = Type.Object(
	{
		previewId: commandId,
		commandId,
		selections: Type.Array(
			Type.Object(
				{
					episode,
					videoIndex: ManualEpisodeDownloadInputSchema.properties.videoIndex,
				},
				{ additionalProperties: false },
			),
			{ minItems: 1, maxItems: 4096 },
		),
	},
	{ additionalProperties: false },
);
export const DownloadActivitySchema = Type.Object({
	planningError: Type.Optional(nullableString),
	authorized: Type.Boolean(),
	destination: nullableString,
	page: Type.Integer(),
	total: Type.Integer(),
	active: Type.Integer(),
	attention: Type.Integer(),
	managedCandidateIds: Type.Array(Type.String(), { maxItems: 2000 }),
	items: Type.Array(
		Type.Object({
			id: Type.String(),
			origin: Type.Union([
				Type.Literal("subscription"),
				Type.Literal("one-off"),
			]),
			canRetryAcquisition: Type.Boolean(),
			canSupplyManualSource: Type.Optional(Type.Boolean()),
			batchId: Type.Optional(commandId),
			revision,
			workKey: Type.String(),
			candidateId: Type.String(),
			episode: Type.Integer(),
			title: Type.String(),
			state: Type.Union([
				Type.Literal("discovering"),
				Type.Literal("pending"),
				Type.Literal("submitting"),
				Type.Literal("unknown"),
				Type.Literal("bound"),
				Type.Literal("blocked"),
				Type.Literal("missing"),
				Type.Literal("available"),
			]),
			transfer: nullableString,
			progress: nullableNumber,
			sharedTransfer: Type.Optional(Type.Boolean()),
			selectedFiles: Type.Optional(
				Type.Array(
					Type.Object({
						path: Type.String(),
						role: Type.Union([Type.Literal("video"), Type.Literal("subtitle")]),
						progress: nullableNumber,
					}),
					{ maxItems: 4096 },
				),
			),
			reviewId: Type.Optional(Type.String()),
			ingestion: Type.Union([
				Type.Literal("not-ready"),
				Type.Literal("discovering"),
				Type.Literal("pending"),
				Type.Literal("validating"),
				Type.Literal("review"),
				Type.Literal("failed"),
				Type.Literal("available"),
			]),
			error: nullableString,
			attempts: Type.Integer(),
			nextAttemptAt: Type.Number(),
			observedAt: nullableNumber,
			createdAt: Type.Number(),
			updatedAt: Type.Number(),
		}),
	),
});
