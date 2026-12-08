import {
	BuildInfoSchema,
	UpdateCheckSchema,
} from "@anishelf/contracts/schemas";
import { Type } from "typebox";
import { buildInfo } from "../../../platform/build-info.js";
import { DomainError } from "../../../shared/errors.js";
import type { HttpInstance } from "../../../transport/instance.js";
import { UpdateChecker } from "./application.js";

const UpdateCheckQuerySchema = Type.Object(
	{
		force: Type.Optional(
			Type.Union([
				Type.Literal("1"),
				Type.Literal("true"),
				Type.Literal("0"),
				Type.Literal("false"),
			]),
		),
	},
	{ additionalProperties: false },
);

export function registerUpdateRoutes(app: HttpInstance): void {
	const checker = new UpdateChecker(buildInfo, app.log);
	app.get(
		"/api/system/info",
		{ schema: { response: { 200: BuildInfoSchema } } },
		async () => buildInfo,
	);
	app.post(
		"/api/system/updates/check",
		{
			schema: {
				querystring: UpdateCheckQuerySchema,
				response: { 200: UpdateCheckSchema },
			},
		},
		async (request) => {
			try {
				const force =
					request.query.force === "1" || request.query.force === "true";
				return await checker.check({ force });
			} catch (cause) {
				throw new DomainError("UPDATE_CHECK_FAILED", "Update check failed.", {
					cause,
				});
			}
		},
	);
}
