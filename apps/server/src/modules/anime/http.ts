import { IdentificationStatusSchema } from "@anishelf/contracts/schemas/anime-catalog";
import type { HttpInstance } from "../../transport/instance.js";
import type { MetadataModule } from "../metadata/public.js";
import { registerCatalogRoutes } from "./anime-catalog/http/catalog.js";
import type { AnimeCatalogApi } from "./anime-catalog/public.js";
import { registerAnimeLibraryRoutes } from "./anime-library/http/library.js";
import type { AnimeLibraryApi } from "./anime-library/public.js";
export function registerAnimeHttp(
	app: HttpInstance,
	owners: {
		library: AnimeLibraryApi;
		identification?: {
			reidentify(fileId: string): Promise<void>;
			reidentifyPending(): void;
			getStatus(): import("@anishelf/contracts/http").IdentificationStatusResponse;
		};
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
	registerAnimeLibraryRoutes(app, owners.library, metadata);
	metadata?.registerHttp(app);
	if (owners.catalog)
		registerCatalogRoutes(app, owners.catalog, owners.identification);
}
