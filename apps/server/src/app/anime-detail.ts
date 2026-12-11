import { workKey, workReference } from "@anishelf/contracts/references";
import {
	AnimeDetailSchema,
	AnimeStatusSchema,
} from "@anishelf/contracts/schemas/anime-detail";
import { MetadataReferenceParamsSchema } from "@anishelf/contracts/schemas/metadata";
import type { Logger } from "pino";
import { Type } from "typebox";
import type { AcquisitionApi } from "../modules/acquisition/public.js";
import type { AnimeApi } from "../modules/anime/public.js";
import { DomainError } from "../shared/errors.js";
import { sendRevalidatedJson } from "../transport/cache.js";
import type { HttpInstance } from "../transport/instance.js";

/** The application is the only read owner that combines Anime and Acquisition. */
export function registerAnimeDetailRoutes(
	app: HttpInstance,
	anime: Pick<AnimeApi, "queries"> & {
		tracking: Pick<AnimeApi["tracking"], "list">;
		trackingBindings?: NonNullable<AnimeApi["trackingBindings"]> | undefined;
	},
	acquisition: {
		subscriptions: Pick<AcquisitionApi["subscriptions"], "get">;
		downloads?: Pick<NonNullable<AcquisitionApi["downloads"]>, "summary">;
	},
	logger: Logger,
): void {
	const read = async (input: Parameters<AnimeApi["queries"]["detail"]>[0]) => {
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
			const { entries, ...snapshot } = anime.tracking.list();
			const binding =
				snapshot.accountId && anime.trackingBindings
					? await anime.trackingBindings.resolve(key, {
							targetProvider: snapshot.provider.key,
							signal: request.signal,
						})
					: undefined;
			const lookupId = binding ? binding.targetMediaId : key;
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
				viewing: {
					...snapshot,
					entry:
						lookupId !== null
							? (entries.find((entry) => entry.mediaId === lookupId) ?? null)
							: null,
					...(binding ? { binding } : {}),
				},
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
