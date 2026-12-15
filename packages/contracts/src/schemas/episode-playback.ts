import { Type } from "typebox";

const text = Type.Union([Type.String(), Type.Null()]);
export const EpisodePlaybackSchema = Type.Union([
	Type.Object({
		episodeId: Type.String(),
		episodeNumber: Type.String(),
		versionCount: Type.Integer(),
		fileId: text,
		sourceVersion: text,
	}),
	Type.Null(),
]);
