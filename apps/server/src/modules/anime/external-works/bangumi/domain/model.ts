import type { Static } from "typebox";
import { Type } from "typebox";

const subjectId = Type.Integer({
	minimum: 1,
	maximum: Number.MAX_SAFE_INTEGER,
});
const subjectImages = Type.Union([
	Type.Object({ large: Type.String(), common: Type.String() }),
	Type.Null(),
]);

// Validate the consumed projection; unrelated upstream fields remain forward compatible.
export const subjectSchema = Type.Object({
	id: subjectId,
	type: Type.Literal(2),
	name: Type.String(),
	name_cn: Type.String(),
	// Wiki values are heterogeneous; the adapter validates only name entries it consumes.
	infobox: Type.Optional(Type.Unknown()),
	summary: Type.String(),
	date: Type.Optional(Type.Union([Type.String(), Type.Null()])),
	platform: Type.String(),
	eps: Type.Integer({ minimum: 0 }),
	images: subjectImages,
	rating: Type.Object({ score: Type.Number({ minimum: 0, maximum: 10 }) }),
	tags: Type.Array(Type.Object({ name: Type.String() })),
});
export type BangumiSubject = Static<typeof subjectSchema>;
export const relationsSchema = Type.Array(
	Type.Object({
		id: subjectId,
		type: Type.Integer(),
		name: Type.String(),
		name_cn: Type.String(),
		images: Type.Optional(subjectImages),
		relation: Type.String({ minLength: 1 }),
	}),
);
type BangumiSubjectRelation = Static<typeof relationsSchema>[number];
export const searchSchema = Type.Object({
	total: Type.Integer({ minimum: 0 }),
	limit: Type.Integer({ minimum: 1 }),
	offset: Type.Integer({ minimum: 0 }),
	data: Type.Array(subjectSchema, { maxItems: 50 }),
});
export type BangumiFailureCode =
	| "invalid-response"
	| "not-found"
	| "unauthorized"
	| "invalid-request"
	| "rate-limited"
	| "unavailable"
	| "busy";
export class BangumiError extends Error {
	constructor(
		readonly failure: {
			code: BangumiFailureCode;
			message: string;
			retryAt: number | null;
		},
		options?: ErrorOptions,
	) {
		super(failure.message, options);
		this.name = "BangumiError";
	}
}
const optionalText = Type.Optional(Type.Union([Type.String(), Type.Null()]));
export const episodeSchema = Type.Object({
	id: subjectId,
	type: Type.Literal(0),
	ep: Type.Optional(Type.Number()),
	sort: Type.Optional(Type.Number()),
	subject_id: Type.Optional(subjectId),
	name: optionalText,
	name_cn: optionalText,
	desc: optionalText,
	airdate: optionalText,
	duration_seconds: Type.Optional(Type.Integer()),
});
export interface BangumiMetadataApi {
	episodes(
		subjectId: number,
		signal: AbortSignal,
	): Promise<Static<typeof episodeSchema>[]>;
	search(
		query: string,
		page: number,
		perPage: number,
		signal: AbortSignal,
	): Promise<{
		items: BangumiSubject[];
		page: number;
		perPage: number;
		total: number;
		hasNextPage: boolean;
	}>;
	get(id: number, signal: AbortSignal): Promise<BangumiSubject>;
	relations(id: number, signal: AbortSignal): Promise<BangumiSubjectRelation[]>;
}
