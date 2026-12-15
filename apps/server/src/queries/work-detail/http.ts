import { workKey, workReference } from "@anishelf/contracts/references";
import {
	AnimeDetailSchema,
	AnimeStatusSchema,
} from "@anishelf/contracts/schemas/anime-detail";
import { MetadataReferenceParamsSchema } from "@anishelf/contracts/schemas/metadata";

import type { Logger } from "pino";
import { Type } from "typebox";
import type { AcquisitionApi } from "../../modules/acquisition/public.js";
import {
	readTrackingEntry,
	type TrackingBindingsApi,
} from "../../modules/tracking/public.js";
import { DomainError } from "../../shared/errors.js";
import { sendRevalidatedJson } from "../../transport/cache.js";
import type { HttpInstance } from "../../transport/instance.js";
import type { WorkDetailQuery } from "./description.js";

/** Status polling reads only tracking and acquisition summaries. */
export function registerAnimeDetailRoutes(
	app: HttpInstance,
	anime: {
		queries: WorkDetailQuery;
		tracking: Omit<
			import("../../modules/tracking/public.js").TrackingListsApi,
			"refreshList"
		>;
		trackingBindings?: Pick<TrackingBindingsApi, "resolve"> | undefined;
	},
	acquisition: {
		subscriptions: Pick<AcquisitionApi["subscriptions"], "get">;
		downloads?: Pick<NonNullable<AcquisitionApi["downloads"]>, "summary">;
	},
	logger: Logger,
): void {
	const read = async (input: Parameters<WorkDetailQuery["detail"]>[0]) => {
		const detail = await anime.queries.detail(input);
		const key = workKey(detail.reference);
		const local = detail.local;
		const bannerVersion = local?.bannerVersion
			? `?v=${local.bannerVersion}`
			: "";
		const result = {
			...detail,
			local: local
				? {
						...local,
						work: {
							...local.work,
							coverUrl: local.work.hasCover
								? `/api/catalog/works/${encodeURIComponent(local.work.id)}/artwork/cover`
								: null,
						},
						bannerUrl: local.hasBanner
							? `/api/catalog/works/${encodeURIComponent(local.work.id)}/artwork/banner${bannerVersion}`
							: null,
					}
				: null,
		};
		logger.trace(
			{ event: "application.anime_detail_read", key, local: Boolean(local) },
			"Unified anime detail read.",
		);
		return result;
	};
	app.get(
		"/api/anime/status/:key",
		{
			schema: {
				params: Type.Object({
					key: Type.String({ minLength: 1, maxLength: 1024 }),
				}),
				response: { 200: AnimeStatusSchema },
			},
		},
		async (request, reply) => {
			reply.header("Cache-Control", "no-store");
			let key: string;
			try {
				key = workKey(workReference(request.params.key));
			} catch {
				throw new DomainError(
					"INVALID_REQUEST",
					"Invalid anime work identity.",
				);
			}
			const viewing = await readTrackingEntry(
				anime.tracking,
				key,
				anime.trackingBindings,
				request.signal,
			);
			const { subscription } = acquisition.subscriptions.get(key, {
				includeDiagnostics: false,
			});
			const activity = acquisition.downloads?.summary(key);
			const downloads = activity
				? {
						total: activity.total,
						active: activity.active,
						attention: activity.attention,
						...(activity.planningError
							? { planningError: activity.planningError }
							: {}),
					}
				: null;
			logger.trace(
				{ event: "application.anime_status_read", key },
				"Anime status read.",
			);
			return {
				viewing,
				subscription: { subscription },
				downloads,
			};
		},
	);

	app.get(
		"/api/anime/details/local/:id",
		{
			compress: { threshold: 1024 },
			schema: {
				params: Type.Object({
					id: Type.String({ minLength: 1, maxLength: 200 }),
				}),
				response: { 200: AnimeDetailSchema },
			},
		},
		async (request, reply) => {
			return sendRevalidatedJson(
				request,
				reply,
				await read({ localWorkId: request.params.id }),
			);
		},
	);
	app.get(
		"/api/anime/details/works/:key",
		{
			compress: { threshold: 1024 },
			schema: {
				params: Type.Object({
					key: Type.String({ minLength: 1, maxLength: 1024 }),
				}),
				response: { 200: AnimeDetailSchema },
			},
		},
		async (request, reply) => {
			return sendRevalidatedJson(
				request,
				reply,
				await read({ key: request.params.key }),
			);
		},
	);
	app.get(
		"/api/anime/details/metadata/:id",
		{
			compress: { threshold: 1024 },
			schema: {
				params: MetadataReferenceParamsSchema,
				response: { 200: AnimeDetailSchema },
			},
		},
		async (request, reply) => {
			return sendRevalidatedJson(
				request,
				reply,
				await read({ metadataId: request.params.id }),
			);
		},
	);
}
