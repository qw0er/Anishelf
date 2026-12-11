import {
	TrackingBindingInspectionSchema,
	TrackingBindingSaveSchema,
} from "@anishelf/contracts/schemas/tracking-binding";
import { Type } from "typebox";
import type { HttpInstance } from "../../../../../transport/instance.js";
import type { TrackingBindingsApi } from "../public.js";

export function registerTrackingBindingRoutes(
	app: HttpInstance,
	bindings: TrackingBindingsApi,
): void {
	const params = Type.Object({
		sourceKey: Type.String({ minLength: 1, maxLength: 1024 }),
	});
	app.get(
		"/api/tracking/bindings/:sourceKey",
		{
			schema: {
				params,
				response: { 200: TrackingBindingInspectionSchema },
			},
		},
		async (request, reply) => {
			reply.header("Cache-Control", "no-store");
			return bindings.inspect(request.params.sourceKey, {
				signal: request.signal,
			});
		},
	);
	app.put(
		"/api/tracking/bindings/:sourceKey",
		{
			schema: {
				params,
				body: TrackingBindingSaveSchema,
				response: { 200: TrackingBindingInspectionSchema },
			},
		},
		async (request) =>
			bindings.save(request.params.sourceKey, request.body, {
				signal: request.signal,
			}),
	);
	app.delete(
		"/api/tracking/bindings/:sourceKey",
		{
			schema: {
				params,
				response: { 200: TrackingBindingInspectionSchema },
			},
		},
		async (request) =>
			bindings.remove(request.params.sourceKey, {
				signal: request.signal,
			}),
	);
}
