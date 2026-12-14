import { Type } from "typebox";
import { Check } from "typebox/value";
import type { AiringPageReader } from "../../../modules/metadata/public.js";
import { type AniListClient, AniListError } from "../domain/model.js";
import { readAniListMetadata } from "../metadata.js";
import { aniListId, aniListWork } from "../provider-mapping.js";

const query = `query WatchingSchedule($ids:[Int], $after:Int!, $before:Int!, $page:Int!) {
 Page(page:$page, perPage:50) {
 pageInfo { currentPage hasNextPage }
 airingSchedules(mediaId_in:$ids, airingAt_greater:$after, airingAt_lesser:$before, sort:[TIME,ID]) {
 mediaId episode airingAt
 }
 }
}`;
const positive = Type.Integer({ minimum: 1 });
const schema = Type.Object({
	Page: Type.Object({
		pageInfo: Type.Object({
			currentPage: positive,
			hasNextPage: Type.Boolean(),
		}),
		airingSchedules: Type.Array(
			Type.Object({ mediaId: positive, episode: positive, airingAt: positive }),
			{ maxItems: 50 },
		),
	}),
});
function invalid(): never {
	throw new AniListError({
		code: "invalid-response",
		message: "Invalid AniList schedule page.",
		retryAt: null,
	});
}
export function createAniListScheduleReader(
	client: AniListClient,
): AiringPageReader {
	return async (keys, { start, end }, page, signal) => {
		signal.throwIfAborted();
		const ids = keys.map((key) => aniListId(key, true));
		const raw = await readAniListMetadata(() =>
			client.execute({ signal }, (sdk) =>
				sdk.graphql.request(query, {
					ids,
					after: Math.ceil(start / 1000) - 1,
					before: Math.ceil(end / 1000),
					page,
				}),
			),
		);
		if (!Check(schema, raw)) invalid();
		return {
			page: raw.Page.pageInfo.currentPage,
			hasNextPage: raw.Page.pageInfo.hasNextPage,
			items: raw.Page.airingSchedules.map(({ mediaId, episode, airingAt }) => ({
				mediaId: aniListWork(mediaId),
				episode,
				airingAt: airingAt * 1000,
			})),
		};
	};
}
