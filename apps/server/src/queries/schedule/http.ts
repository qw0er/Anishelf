import {
	AnimeScheduleQuerySchema,
	AnimeScheduleSchema,
} from "@anishelf/contracts/schemas/anime-schedule";
import { sendRevalidatedJson } from "../../transport/cache.js";
import type { HttpInstance } from "../../transport/instance.js";
import type { ScheduleQueries } from "./query.js";
export function registerScheduleRoutes(
	app: HttpInstance,
	schedule: ScheduleQueries,
) {
	const schema = {
		querystring: AnimeScheduleQuerySchema,
		response: { 200: AnimeScheduleSchema },
	};
	app.get(
		"/api/anime/schedule",
		{ compress: { threshold: 1024 }, schema },
		async (request, reply) =>
			sendRevalidatedJson(request, reply, await schedule.read(request.query)),
	);
	app.post(
		"/api/anime/schedule/refresh",
		{ schema },
		async (request, reply) => {
			reply.header("Cache-Control", "no-store");
			return schedule.read(request.query, true);
		},
	);
}
