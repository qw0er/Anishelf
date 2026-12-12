import { type TSchema, Type } from "typebox";
import { EpochMsSchema, MetadataProviderKeySchema } from "./common.ts";

const text = Type.Union([Type.String(), Type.Null()]);
const integer = Type.Union([Type.Integer({ minimum: 0 }), Type.Null()]);
export const MetadataProvidersResponseSchema = Type.Array(
	Type.Object({
		key: MetadataProviderKeySchema,
		name: Type.String(),
		metadata: Type.Literal(true),
		tracking: Type.Boolean(),
	}),
);
export const MetadataReferenceSchema = Type.Object({
	id: Type.String(),
});
const summary = {
	displayTitle: Type.Optional(Type.String()),
	provider: Type.String(),
	unavailableFields: Type.Array(Type.String()),
	reference: MetadataReferenceSchema,
	titles: Type.Array(
		Type.Object({
			value: Type.String(),
			searchKind: Type.Optional(
				Type.Union([Type.Literal("romaji"), Type.Literal("english")]),
			),
			language: text,
			kind: Type.Union([
				Type.Literal("romaji"),
				Type.Literal("english"),
				Type.Literal("native"),
				Type.Literal("alias"),
			]),
		}),
	),
	year: integer,
	format: text,
	status: text,
	episodeCount: integer,
	nextAiringEpisode: Type.Optional(
		Type.Union([
			Type.Object({
				episode: Type.Integer({ minimum: 1 }),
				airingAt: EpochMsSchema,
			}),
			Type.Null(),
		]),
	),
	airingSeason: text,
	coverUrl: text,
};
const date = Type.Union([
	Type.Object({ year: integer, month: integer, day: integer }),
	Type.Null(),
]);
const failure = Type.Object({
	code: Type.String(),
	message: Type.String(),
	retryAt: integer,
});
const envelope = <T extends ReturnType<typeof Type.Object>>(data: T) =>
	Type.Object({
		snapshotId: Type.String(),
		fetchedAt: EpochMsSchema,
		stale: Type.Boolean(),
		refreshing: Type.Boolean(),
		refreshError: Type.Union([failure, Type.Null()]),
		data,
	});
const page = <T extends TSchema>(item: T) =>
	Type.Object({
		unavailable: Type.Optional(Type.Boolean()),
		items: Type.Array(item),
		page: Type.Integer(),
		perPage: Type.Integer(),
		total: Type.Optional(Type.Integer({ minimum: 0 })),
		hasNextPage: Type.Boolean(),
	});
export const MetadataSearchResponseSchema = envelope(
	page(Type.Object(summary)),
);
export const MetadataDetailsResponseSchema = envelope(
	Type.Object({
		...summary,
		description: text,
		bannerUrl: text,
		startDate: date,
		endDate: date,
		durationMinutes: integer,
		country: text,
		source: text,
		genres: Type.Array(Type.String()),
		tags: Type.Array(
			Type.Object({
				name: Type.String(),
				rank: integer,
				spoiler: Type.Boolean(),
			}),
		),
		studios: Type.Array(Type.Object({ name: Type.String() })),
		averageScore: integer,
		streamingEpisodes: Type.Array(
			Type.Object({ title: text, url: text, site: text, thumbnail: text }),
		),
		episodeCatalog: Type.Union([
			Type.Literal("available"),
			Type.Literal("unavailable"),
		]),
	}),
);
export const MetadataRelationsResponseSchema = envelope(
	page(
		Type.Union([
			Type.Object({ type: Type.String(), work: Type.Object(summary) }),
			Type.Object({
				type: Type.String(),
				external: Type.Object({
					url: Type.String(),
					titles: summary.titles,
					displayTitle: summary.displayTitle,
					format: Type.String(),
					year: integer,
				}),
			}),
		]),
	),
);
export const MetadataEpisodesResponseSchema = envelope(
	Type.Object({
		unavailable: Type.Boolean(),
		items: Type.Array(
			Type.Object({
				number: Type.Integer({ minimum: 1 }),
				title: text,
				originalTitle: text,
				description: text,
				durationSeconds: integer,
				airDate: text,
			}),
		),
	}),
);
export const MetadataAiringResponseSchema = envelope(
	page(
		Type.Object({
			id: Type.String(),
			episode: Type.Integer(),
			airingAt: EpochMsSchema,
		}),
	),
);
export const MetadataReferenceParamsSchema = Type.Object(
	{
		id: Type.String({ minLength: 1, maxLength: 200 }),
	},
	{ additionalProperties: false },
);
export const MetadataPageQuerySchema = Type.Object(
	{
		page: Type.Optional(Type.String({ pattern: "^[1-9][0-9]{0,3}$" })),
		perPage: Type.Optional(Type.String({ pattern: "^[1-9][0-9]?$" })),
	},
	{ additionalProperties: false },
);
export const MetadataSearchQuerySchema = Type.Object(
	{
		...MetadataPageQuerySchema.properties,
		provider: Type.Optional(MetadataProviderKeySchema),
		query: Type.String({ minLength: 1, maxLength: 200 }),
	},
	{ additionalProperties: false },
);
