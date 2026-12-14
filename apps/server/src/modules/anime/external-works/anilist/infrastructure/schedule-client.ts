import { Type } from "typebox";
import { Check } from "typebox/value";
import { type AniListClient, AniListError } from "../domain/model.js";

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
export async function readAniListSchedule(
	client: AniListClient,
	mediaIds: readonly number[],
	start: number,
	end: number,
	signal: AbortSignal,
) {
	const results = new Map<
		string,
		{ mediaId: number; episode: number; airingAt: number }
	>();
	for (let offset = 0; offset < mediaIds.length; offset += 500) {
		const ids = mediaIds.slice(offset, offset + 500);
		const allowed = new Set(ids);
		for (let page = 1; ; page++) {
			signal.throwIfAborted();
			if (page > 100) invalid();
			const raw = await client.execute({ signal }, (sdk) =>
				sdk.graphql.request(query, {
					ids,
					after: start / 1000 - 1,
					before: end / 1000,
					page,
				}),
			);
			if (!Check(schema, raw) || raw.Page.pageInfo.currentPage !== page)
				invalid();
			const previous = results.size;
			for (const row of raw.Page.airingSchedules) {
				const airingAt = row.airingAt * 1000;
				if (!allowed.has(row.mediaId) || airingAt < start || airingAt >= end)
					invalid();
				results.set(`${row.mediaId}:${row.episode}`, { ...row, airingAt });
			}
			if (!raw.Page.pageInfo.hasNextPage) break;
			if (results.size === previous) invalid();
		}
	}
	return [...results.values()];
}
