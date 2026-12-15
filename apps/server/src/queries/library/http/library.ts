import {
	AnimeLibraryQuerySchema,
	AnimeLibrarySchema,
} from "@anishelf/contracts/schemas/anime-library";
import { sendRevalidatedJson } from "../../../transport/cache.js";
import type { HttpInstance } from "../../../transport/instance.js";
import { coverUrl } from "../../presentation.js";
import type { LibraryCard } from "../domain/model.js";
import type { AnimeLibraryApi } from "../public.js";
export function registerAnimeLibraryRoutes(
	app: HttpInstance,
	library: AnimeLibraryApi,
	artwork?: {
		cachedArtworkId(
			reference: LibraryCard["reference"],
			kind: "cover",
		): Promise<string | null>;
	},
) {
	app.get(
		"/api/anime/library",
		{
			compress: { threshold: 1024 },
			schema: {
				querystring: AnimeLibraryQuerySchema,
				response: { 200: AnimeLibrarySchema },
			},
		},
		async (request, reply) => {
			const { generation, includeTracking, page, perPage, year, ...filters } =
				request.query;
			const result = await library.list(
				{
					...filters,
					includeTracking: includeTracking !== "false",
					...(page ? { page: Number(page) } : {}),
					...(perPage ? { perPage: Number(perPage) } : {}),
					...(year ? { year: Number(year) } : {}),
				},
				generation,
			);
			return sendRevalidatedJson(request, reply, {
				...result,
				items: await Promise.all(
					result.items.map(
						async ({ hasCover, coverVersion, remoteCoverUrl, ...card }) => ({
							...card,
							coverUrl: await coverUrl(
								card,
								{ hasCover, coverVersion, remoteCoverUrl },
								artwork,
							),
						}),
					),
				),
			});
		},
	);
}
