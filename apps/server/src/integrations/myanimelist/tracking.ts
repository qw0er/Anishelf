import { workKey, workReference } from "@anishelf/contracts/references";
import { cloudTrackingCapabilities } from "@anishelf/contracts/tracking";
import { type Static, type TSchema, Type } from "typebox";
import { Check } from "typebox/value";
import {
	type TrackingLease,
	TrackingProviderError,
	type ViewingStatus,
} from "../../modules/tracking/domain/list.js";
import type {
	TrackingDesiredState,
	TrackingRemoteState,
} from "../../modules/tracking/domain/operation.js";
import type {
	TrackingAccountProvider,
	TrackingListProvider,
	TrackingUpdateProvider,
} from "../../modules/tracking/ports.js";
import { DomainError } from "../../shared/errors.js";
import { externalId } from "../../shared/external-reference.js";
import { credential, exchange, refresh } from "./oauth.js";

const statuses = {
	watching: "watching",
	completed: "completed",
	on_hold: "paused",
	dropped: "dropped",
	plan_to_watch: "planned",
} as const;
const id = Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
const listStatus = Type.Object({
	status: Type.Union(Object.keys(statuses).map((key) => Type.Literal(key))),
	is_rewatching: Type.Boolean(),
	num_episodes_watched: Type.Integer({ minimum: 0 }),
	updated_at: Type.String(),
});
const details = Type.Object({
	id,
	my_list_status: Type.Optional(Type.Union([listStatus, Type.Null()])),
});
const list = Type.Object({
	data: Type.Array(
		Type.Object({
			node: Type.Object({
				id,
				title: Type.String({ minLength: 1 }),
				main_picture: Type.Optional(Type.Object({ medium: Type.String() })),
				media_type: Type.Optional(Type.String()),
				start_date: Type.Optional(Type.String()),
				num_episodes: Type.Optional(Type.Integer({ minimum: 0 })),
			}),
			list_status: listStatus,
		}),
	),
	paging: Type.Object({ next: Type.Optional(Type.String()) }),
});
export const malTracking = {
	key: "mal",
	name: "MyAnimeList",
	authorization: { kind: "oauth2", url: "https://myanimelist.net/apiconfig" },
	capabilities: {
		...cloudTrackingCapabilities,
		progress: "cumulative-episodes",
		maximumProgress: 2147483647,
		statuses: [
			"watching",
			"completed",
			"paused",
			"dropped",
			"planned",
			"rewatching",
		],
	},
} satisfies import("../../modules/tracking/domain/model.js").TrackingProviderDescriptor;
function remote(
	media: number,
	raw: Static<typeof listStatus>,
): TrackingRemoteState {
	const updatedAt = Date.parse(raw.updated_at);
	if (!Number.isFinite(updatedAt))
		throw new TrackingProviderError("invalid-response", null);
	return {
		id: externalId("mal", String(media)),
		status: raw.is_rewatching
			? "rewatching"
			: statuses[raw.status as keyof typeof statuses],
		progress: raw.num_episodes_watched,
		updatedAt,
	};
}
function mediaNumber(key: string) {
	const ref = workReference(key);
	if (
		ref.provider !== "mal" ||
		!Check(id, Number(ref.id)) ||
		String(Number(ref.id)) !== ref.id
	)
		throw new TrackingProviderError("invalid-request", null);
	return Number(ref.id);
}
async function request<T extends TSchema>(
	path: string,
	raw: string,
	signal: AbortSignal,
	schema: T,
	body?: URLSearchParams,
): Promise<Static<T>> {
	try {
		const response = await fetch(`https://api.myanimelist.net/v2/${path}`, {
			headers: { Authorization: `Bearer ${credential(raw).access}` },
			redirect: "error",
			signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
			...(body ? { method: "PATCH", body } : {}),
		});
		if (response.status === 401)
			throw new TrackingProviderError("unauthorized", null);
		if (response.status === 429)
			throw new TrackingProviderError("rate-limited", Date.now() + 60000);
		if (response.status === 404)
			throw new TrackingProviderError("not-found", null);
		if (response.status === 400)
			throw new TrackingProviderError("invalid-request", null);
		if (!response.ok) throw new TrackingProviderError("unavailable", null);
		const data: unknown = await response.json();
		if (!Check(schema, data))
			throw new TrackingProviderError("invalid-response", null);
		return data;
	} catch (error) {
		signal.throwIfAborted();
		if (error instanceof TrackingProviderError) throw error;
		throw new TrackingProviderError("unavailable", null);
	}
}
export class MalTracking
	implements
		TrackingAccountProvider,
		TrackingListProvider,
		TrackingUpdateProvider
{
	readonly exchange = exchange;
	readonly refresh = refresh;
	async viewer(raw: string, signal: AbortSignal) {
		try {
			const account = await request(
				"users/@me",
				raw,
				signal,
				Type.Object({ id, name: Type.String({ minLength: 1 }) }),
			);
			return { id: externalId("mal", String(account.id)), name: account.name };
		} catch (error) {
			signal.throwIfAborted();
			if (
				error instanceof TrackingProviderError &&
				error.code === "unauthorized"
			)
				throw new DomainError(
					"TRACKING_AUTHORIZATION_REQUIRED",
					"Reconnect MyAnimeList.",
				);
			if (
				error instanceof TrackingProviderError &&
				error.code === "rate-limited"
			)
				throw new DomainError(
					"TRACKING_RATE_LIMITED",
					"MyAnimeList rate limit reached.",
				);
			throw new DomainError(
				"TRACKING_UNAVAILABLE",
				"MyAnimeList account check failed.",
			);
		}
	}
	async read(lease: TrackingLease, signal: AbortSignal) {
		const entries: import("../../modules/tracking/domain/list.js").TrackingListEntry[] =
			[];
		const seen = new Set<number>();
		for (let page = 0; page < 200; page++) {
			const result = await request(
				"users/@me/animelist?nsfw=true&fields=list_status,media_type,start_date,num_episodes&limit=500&offset=" +
					entries.length,
				lease.credential,
				signal,
				list,
			);
			for (const { node, list_status } of result.data) {
				if (seen.has(node.id))
					throw new TrackingProviderError("invalid-response", null);
				seen.add(node.id);
				entries.push({
					...remote(node.id, list_status),
					mediaId: workKey({
						provider: "mal",
						mediaType: "anime",
						id: String(node.id),
					}),
					titles: [node.title],
					format: node.media_type?.toUpperCase() ?? null,
					year: Number(node.start_date?.slice(0, 4)) || null,
					episodeCount: node.num_episodes || null,
					coverUrl: node.main_picture?.medium ?? null,
				});
			}
			if (!result.paging.next) return entries;
			if (!result.data.length) break;
		}
		throw new TrackingProviderError("invalid-response", null);
	}
	async get(lease: TrackingLease, mediaId: string, signal: AbortSignal) {
		const number = mediaNumber(mediaId);
		const result = await request(
			`anime/${number}?fields=my_list_status`,
			lease.credential,
			signal,
			details,
		);
		if (result.id !== number)
			throw new TrackingProviderError("invalid-response", null);
		return result.my_list_status ? remote(number, result.my_list_status) : null;
	}
	async save(
		lease: TrackingLease,
		mediaId: string,
		entryId: string | null,
		desired: TrackingDesiredState,
		signal: AbortSignal,
		context?: { remote: TrackingRemoteState | null },
	) {
		const number = mediaNumber(mediaId);
		const before = await this.get(lease, mediaId, signal);
		if (
			(before?.id ?? null) !== entryId ||
			(context &&
				(before?.progress !== context.remote?.progress ||
					before?.status !== context.remote?.status))
		)
			throw new TrackingProviderError("remote-changed", null);
		const body = new URLSearchParams();
		if (desired.status) {
			const status: ViewingStatus = desired.status;
			const mapped = Object.entries(statuses).find(
				([, value]) => value === status,
			)?.[0];
			body.set("status", mapped ?? "watching");
			body.set("is_rewatching", String(status === "rewatching"));
		}
		if (desired.progress !== undefined)
			body.set("num_watched_episodes", String(desired.progress));
		const result = await request(
			`anime/${number}/my_list_status`,
			lease.credential,
			signal,
			listStatus,
			body,
		);
		return remote(number, result);
	}
}
