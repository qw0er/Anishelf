import { Type } from "typebox";
export const TrackingProviderSchema = Type.Object({
	key: Type.String({ minLength: 1 }),
	name: Type.String(),
	authorization: Type.Union([
		Type.Object({ kind: Type.Literal("oauth2"), url: Type.String() }),
		Type.Object({
			kind: Type.Literal("credential"),
			label: Type.String(),
			personalToken: Type.Optional(Type.Boolean()),
			url: Type.Union([Type.String(), Type.Null()]),
		}),
		Type.Object({ kind: Type.Literal("none") }),
	]),
	capabilities: Type.Object({
		supportsRefresh: Type.Boolean(),
		supportsBinding: Type.Boolean(),
		supportsWatchingAutomation: Type.Boolean(),
		targetIdentity: Type.Union([
			Type.Literal("provider"),
			Type.Literal("work"),
		]),
		delivery: Type.Union([Type.Literal("queued"), Type.Literal("immediate")]),
		progress: Type.Union([
			Type.Literal("cumulative-episodes"),
			Type.Literal("episode-collections"),
		]),
		maximumProgress: Type.Integer({ minimum: 0 }),
		statuses: Type.Array(
			Type.Union([
				Type.Literal("watching"),
				Type.Literal("planned"),
				Type.Literal("completed"),
				Type.Literal("paused"),
				Type.Literal("dropped"),
				Type.Literal("rewatching"),
			]),
		),
	}),
});
