import type { HttpInstance } from "../../transport/instance.js";
import { registerTrackingBindingRoutes } from "./http/bindings.js";
import { registerTrackingListRoutes } from "./http/lists.js";
import { registerTrackingRoutes } from "./http/tracking.js";
import { registerTrackingUpdateRoutes } from "./http/updates.js";
import type {
	TrackingApi,
	TrackingBindingsApi,
	TrackingViewingApi,
} from "./public.js";
export function registerTrackingHttp(
	app: HttpInstance,
	owners: {
		tracking: TrackingApi;
		trackingBindings?: TrackingBindingsApi | undefined;
		viewing?: TrackingViewingApi | undefined;
	},
) {
	registerTrackingRoutes(app, owners.tracking);
	registerTrackingListRoutes(app, owners.tracking, owners.trackingBindings);
	if (owners.trackingBindings) {
		registerTrackingBindingRoutes(app, owners.trackingBindings);
	}
	registerTrackingUpdateRoutes(app, owners.tracking, owners.viewing);
}
