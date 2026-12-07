import { randomUUID } from "node:crypto";
import { desktopOrigin } from "@anishelf/contracts/defaults";
import { HealthResponseSchema } from "@anishelf/contracts/schemas";
import compress from "@fastify/compress";
import cors, { type FastifyCorsOptions } from "@fastify/cors";
import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import Fastify, {
	type FastifyPluginAsync,
	LogController,
	type RawServerDefault,
} from "fastify";
import type { Logger } from "pino";
import type { DeploymentConfig } from "../../modules/system/public.js";
import { apiError, classifyHttpError } from "../../transport/errors.js";
import type { HttpInstance } from "../../transport/instance.js";
import {
	checkRequestOrigin,
	isDesktopApiRequest,
} from "../../transport/security.js";
import { registerFrontend } from "../../transport/static.js";
export function createHttpApp(options: {
	config: Pick<
		DeploymentConfig,
		"host" | "port" | "publicOrigin" | "trustedProxies" | "allowedHosts"
	>;
	logger: Logger;
	bodyLimit?: number;
	development?: boolean;
	frontendRoot?: string;
	configure?: (app: HttpInstance) => Promise<void>;
	registrations: readonly ((app: HttpInstance) => void)[];
	closeDependencies: () => Promise<void>;
}) {
	options.logger.info(
		{
			event: "http.proxy_configured",
			trustedProxies: options.config.trustedProxies ?? ["loopback"],
			publicOrigin: options.config.publicOrigin,
			allowedHosts: options.config.allowedHosts ?? [],
			accessMode: options.config.allowedHosts?.length
				? "restricted-hosts"
				: "automatic",
			cookieTransport: "automatic",
			bodyLimit: options.bodyLimit ?? 64 * 1024,
		},
		"HTTP proxy trust configured.",
	);
	const app = Fastify({
		loggerInstance: options.logger,
		logController: new LogController({ disableRequestLogging: true }),
		genReqId: () => randomUUID(),
		requestIdHeader: false,
		trustProxy: [...(options.config.trustedProxies ?? ["loopback"])],
		bodyLimit: options.bodyLimit ?? 64 * 1024,
		forceCloseConnections: "idle",
		ajv: { customOptions: { removeAdditional: false, coerceTypes: false } },
	}).withTypeProvider<TypeBoxTypeProvider>();
	app.addHook("onRequest", async (request, reply) => {
		reply.header("x-request-id", request.id);
		reply.header("Referrer-Policy", "no-referrer");
		request.log.trace(
			{
				event: "http.request_started",
				method: request.method,
				route: request.routeOptions.url,
			},
			"HTTP request started.",
		);
		checkRequestOrigin(request, options.config, options.development ?? false);
	});
	app.addHook("onResponse", async (request, reply) => {
		const context = {
			event: "http.request_completed",
			method: request.method,
			route: request.routeOptions.url,
			statusCode: reply.statusCode,
			durationMs: reply.elapsedTime,
		};
		if (reply.statusCode >= 500)
			request.log.error(context, "HTTP request completed with a server error.");
		else if (reply.statusCode >= 400)
			request.log.debug(context, "HTTP request rejected.");
		else request.log.trace(context, "HTTP request completed.");
	});
	app.setErrorHandler((error, request, reply) => {
		if (
			error instanceof Error &&
			error.name === "AbortError" &&
			(request.raw.aborted || reply.raw.destroyed)
		) {
			request.log.debug(
				{
					event: "http.request_cancelled",
					method: request.method,
					route: request.routeOptions.url,
				},
				"Disconnected HTTP request cancelled.",
			);
			return reply.hijack();
		}
		const { code, status, retryAt } = classifyHttpError(error);
		if (retryAt !== undefined)
			reply.header(
				"Retry-After",
				String(Math.max(0, Math.ceil((retryAt - Date.now()) / 1000))),
			);
		if (status >= 500)
			request.log.error(
				{ event: "http.request_failed", err: error },
				"HTTP request failed.",
			);
		if (status < 500)
			request.log.debug(
				{ event: "http.request_rejected", code, statusCode: status },
				"HTTP request rejected.",
			);
		return reply.code(status).send(apiError(code, request.id));
	});
	app.setNotFoundHandler((request, reply) =>
		reply.code(404).send(apiError("ROUTE_NOT_FOUND", request.id)),
	);
	app.addHook("onClose", options.closeDependencies);
	const registerRoutes: FastifyPluginAsync<
		Record<never, never>,
		RawServerDefault,
		TypeBoxTypeProvider,
		Logger
	> = async (http) => {
		const desktopCors: FastifyCorsOptions = {
			origin: desktopOrigin,
			methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"],
			allowedHeaders: ["Authorization", "Content-Type", "Range"],
			exposedHeaders: [
				"Accept-Ranges",
				"Content-Range",
				"Content-Disposition",
				"Retry-After",
				"X-Request-Id",
			],
		};
		await http.register(cors, {
			delegator(request, callback) {
				callback(
					null,
					isDesktopApiRequest(request) ? desktopCors : { origin: false },
				);
			},
		});
		await http.register(compress, {
			global: false,
			globalDecompression: false,
			encodings: ["br", "gzip"],
		});
		http.addHook("onSend", async (request, reply, payload) => {
			if (
				/^\/api(?:[/?]|$)/.test(request.url) &&
				!reply.hasHeader("Cache-Control")
			)
				reply.header("Cache-Control", "no-store");
			return payload;
		});
		http.get(
			"/api/health",
			{ schema: { response: { 200: HealthResponseSchema } } },
			async () => ({ status: "ok" as const }),
		);
		// A response to an asset request carrying a pre-login cookie must not
		// clear the new cookie issued by the API during sign-in.
		await http.register(async (api: HttpInstance) => {
			await options.configure?.(api);
			for (const register of options.registrations) register(api);
			for (const path of options.frontendRoot ? ["/api", "/api/*"] : []) {
				api.get(path, (request, reply) =>
					reply.code(404).send(apiError("ROUTE_NOT_FOUND", request.id)),
				);
			}
		});
		if (options.frontendRoot)
			await registerFrontend(http, options.frontendRoot);
	};
	app.register(registerRoutes);
	return app;
}
