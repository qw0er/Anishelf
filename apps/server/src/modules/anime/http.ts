import { IdentificationStatusSchema } from "@anishelf/contracts/schemas/anime-catalog";
import type { HttpInstance } from "../../transport/instance.js";
import type { MetadataModule } from "../metadata/public.js";
import { registerCatalogRoutes } from "./anime-catalog/http/catalog.js";
import type { AnimeCatalogApi } from "./anime-catalog/public.js";
import { registerAnimeLibraryRoutes } from "./anime-library/http/library.js";
import type { AnimeLibraryApi } from "./anime-library/public.js";
import { registerTrackingBindingRoutes } from "./external-works/tracking/http/bindings.js";
import { registerTrackingListRoutes } from "./external-works/tracking/http/lists.js";
import { registerTrackingRoutes } from "./external-works/tracking/http/tracking.js";
import { registerTrackingUpdateRoutes } from "./external-works/tracking/http/updates.js";
import type {
	TrackingApi,
	TrackingBindingsApi,
	TrackingViewingApi,
} from "./external-works/tracking/public.js";
export function registerAnimeHttp(
	app: HttpInstance,
	owners: {
		tracking: TrackingApi;
		trackingBindings?: TrackingBindingsApi | undefined;
		viewing?: TrackingViewingApi | undefined;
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
	registerTrackingRoutes(app, owners.tracking);
	registerTrackingListRoutes(app, owners.tracking, owners.trackingBindings);
	if (owners.trackingBindings) {
		registerTrackingBindingRoutes(app, owners.trackingBindings);
	}
	registerTrackingUpdateRoutes(app, owners.tracking, owners.viewing);
	const metadata = owners.metadata;
	registerAnimeLibraryRoutes(app, owners.library, metadata);
	metadata?.registerHttp(app);
	if (owners.catalog)
		registerCatalogRoutes(app, owners.catalog, owners.identification);
}
