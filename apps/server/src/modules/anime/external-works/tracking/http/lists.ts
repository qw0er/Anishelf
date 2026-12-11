import {
	TrackingEntrySchema,
	TrackingGenerationSchema,
	TrackingListSchema,
} from "@anishelf/contracts/schemas/tracking-list";
import { Type } from "typebox";
import type { HttpInstance } from "../../../../../transport/instance.js";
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
		async (request) => {
			const { entries, ...snapshot } = lists.list(request.query.generation);
			const binding =
				snapshot.accountId && bindings
					? await bindings.resolve(request.params.mediaId, {
							targetProvider: snapshot.provider.key,
							signal: request.signal,
						})
					: undefined;
			const lookupId = binding ? binding.targetMediaId : request.params.mediaId;
			return {
				...snapshot,
				entry:
					lookupId !== null
						? (entries.find((item) => item.mediaId === lookupId) ?? null)
						: null,
				...(binding ? { binding } : {}),
			};
		},
	);
}
