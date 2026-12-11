import { Type } from "typebox";

export const TrackingBindingModeSchema = Type.Union([
	Type.Literal("same-provider"),
	Type.Literal("manual"),
	Type.Literal("automatic"),
	Type.Literal("unmapped"),
]);

export const TrackingBindingSummarySchema = Type.Object({
	mode: TrackingBindingModeSchema,
	sourceKey: Type.String({ minLength: 1 }),
	targetProvider: Type.String({ minLength: 1 }),
	targetMediaId: Type.Union([Type.String({ minLength: 1 }), Type.Null()]),
	targetTitle: Type.Union([Type.String(), Type.Null()]),
	episodeOffset: Type.Integer({ minimum: -5000, maximum: 5000 }),
});

export const TrackingBindingRecommendationSchema = Type.Object({
	mediaId: Type.String({ minLength: 1 }),
	provider: Type.String({ minLength: 1 }),
	id: Type.String({ minLength: 1 }),
	title: Type.Union([Type.String(), Type.Null()]),
	year: Type.Union([Type.Integer(), Type.Null()]),
	format: Type.Union([Type.String(), Type.Null()]),
	episodeCount: Type.Union([Type.Integer(), Type.Null()]),
	coverUrl: Type.Union([Type.String(), Type.Null()]),
	episodeOffset: Type.Integer({ minimum: -5000, maximum: 5000 }),
	datasets: Type.Array(Type.String()),
	hopCount: Type.Integer({ minimum: 1, maximum: 3 }),
});

export const TrackingBindingInspectionSchema = Type.Object({
	binding: TrackingBindingSummarySchema,
	recommendations: Type.Array(TrackingBindingRecommendationSchema),
});

export const TrackingBindingSaveSchema = Type.Object(
	{
		target: Type.String({ minLength: 1, maxLength: 500 }),
		episodeOffset: Type.Optional(
			Type.Integer({ minimum: -5000, maximum: 5000 }),
		),
	},
	{ additionalProperties: false },
);
