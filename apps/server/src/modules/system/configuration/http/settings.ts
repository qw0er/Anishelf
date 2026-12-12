import { createSettingsSchemas } from "@anishelf/contracts/schemas";
import type { HttpInstance } from "../../../../transport/instance.js";
import type { SettingsApplication } from "../application/settings.js";
import { settingsResponse } from "./settings-presenter.js";

export function registerSettingsRoutes(
	app: HttpInstance,
	settings: SettingsApplication,
): void {
	const { SettingsResponseSchema, UpdateSettingsRequestSchema } =
		createSettingsSchemas();
	app.get(
		"/api/settings",
		{ schema: { response: { 200: SettingsResponseSchema } } },
		async () =>
			settingsResponse(
				settings.getSettings(),
				settings.defaultMetadataProvider,
			),
	);
	app.put(
		"/api/settings",
		{
			schema: {
				body: UpdateSettingsRequestSchema,
				response: { 200: SettingsResponseSchema },
			},
		},
		async (request) =>
			settingsResponse(
				await settings.updateSettings(request.body),
				settings.defaultMetadataProvider,
			),
	);
}
