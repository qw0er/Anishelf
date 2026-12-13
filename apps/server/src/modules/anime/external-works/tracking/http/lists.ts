import {
	TrackingEntrySchema,
	TrackingGenerationSchema,
	TrackingListSchema,
} from "@anishelf/contracts/schemas/tracking-list";
import { Type } from "typebox";
import type { HttpInstance } from "../../../../../transport/instance.js";
import { readTrackingEntry } from "../domain/entry.js";
import type { TrackingBindingsApi, TrackingListsApi } from "../public.js";

export function registerTrackingListRoutes(
	app: HttpInstance,
	lists: TrackingListsApi,
	bindings?: Pick<TrackingBindingsApi, "resolve">,
) {
	app.post(
		"/api/tracking/refresh",
		{
			schema: {
				body: TrackingGenerationSchema,
				response: { 200: TrackingListSchema },
			},
		},
		async (request) => lists.refreshList(request.body.generation),
	);
	app.get(
		"/api/tracking/entries/:mediaId",
		{
			schema: {
				params: Type.Object({
					mediaId: Type.String({ minLength: 1, maxLength: 1024 }),
				}),
				querystring: TrackingGenerationSchema,
				response: { 200: TrackingEntrySchema },
			},
		},
		async (request) =>
			readTrackingEntry(
				lists,
				request.params.mediaId,
				bindings,
				request.signal,
				request.query.generation,
			),
	);
}
