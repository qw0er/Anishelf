import { IdentificationStatusSchema } from "@anishelf/contracts/schemas/anime-catalog";
import { registerAnimeLibraryRoutes } from "../../queries/library/http/library.js";
import type { AnimeLibraryApi } from "../../queries/library/public.js";
import { registerScheduleRoutes } from "../../queries/schedule/http.js";
import type { ScheduleQueries } from "../../queries/schedule/query.js";
import type { HttpInstance } from "../../transport/instance.js";
import type { AnimeCatalogApi } from "../catalog/public.js";
import type { MetadataModule } from "../metadata/public.js";

interface CatalogIdentification {
	reidentify(fileId: string): Promise<void>;
	reidentifyPending(): void;
	getStatus(): import("@anishelf/contracts/http").IdentificationStatusResponse;
}
export function registerAnimeHttp(
	app: HttpInstance,
	owners: {
		library: AnimeLibraryApi;
		schedule: ScheduleQueries;
		identification?: CatalogIdentification;
		registerCatalogRoutes(
			app: HttpInstance,
			catalog: AnimeCatalogApi,
			identification?: CatalogIdentification,
		): void;
		metadata:
			| (Pick<MetadataModule, "cachedArtworkId"> & {
					registerHttp(app: HttpInstance): void;
			  })
			| undefined;
		catalog: AnimeCatalogApi | undefined;
	},
): void {
	if (owners.identification)
		app.get(
			"/api/anime/identification",
			{ schema: { response: { 200: IdentificationStatusSchema } } },
			async (_request, reply) => {
				reply.header("Cache-Control", "no-store");
				return owners.identification?.getStatus();
			},
		);
	const metadata = owners.metadata;
	registerScheduleRoutes(app, owners.schedule);
	registerAnimeLibraryRoutes(app, owners.library, metadata);
	metadata?.registerHttp(app);
	if (owners.catalog)
		owners.registerCatalogRoutes(app, owners.catalog, owners.identification);
}
