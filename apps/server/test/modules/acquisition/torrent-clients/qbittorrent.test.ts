import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { ApplicationDatabase } from "../../../../src/app/bootstrap/database.js";
import { createHttpApp } from "../../../../src/app/bootstrap/http.js";
import {
	createAuthenticationModule,
	createSystemModule,
} from "../../../../src/modules/system/create.js";
import { registerSystemHttp } from "../../../../src/modules/system/http.js";

const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
	for (const close of cleanup.splice(0).reverse()) await close();
});
const headers = { host: "127.0.0.1:3000" };

async function fixture() {
	const dataDir = await mkdtemp(join(tmpdir(), "anishelf-qbt-"));
	cleanup.push(() => rm(dataDir, { recursive: true, force: true }));
	const database = ApplicationDatabase.openMemory();
	const logger = pino({ enabled: false });
	const auth = await createAuthenticationModule({
		logger,
		dataDir,
		store: database.authentication,

		sources: { version: async () => "one" },
	});
	const system = await createSystemModule({ ANISHELF_DATA_DIR: dataDir });
	const app = createHttpApp({
		config: { host: "127.0.0.1", port: 3000 },
		logger,
		configure: auth.registerHttp,
		registrations: [
			(app) =>
				registerSystemHttp(app, system.api, {
					applySettingsChange: (patch, save) => save(patch),
				}),
		],
		closeDependencies: async () => database.close(),
	});
	cleanup.push(() => app.close());
	await app.ready();
	const session = await app.inject({ url: "/api/auth/session", headers });
	const token = session.json().csrfToken as string;
	const login = await app.inject({
		method: "POST",
		url: "/api/auth/login",
		headers: {
			...headers,
			cookie: session.cookies.map((c) => `${c.name}=${c.value}`).join("; "),
			"x-csrf-token": token,
		},
		payload: { password: auth.initialPassword },
	});
	expect(login.statusCode).toBe(200);
	const cookie = login.cookies.map((c) => `${c.name}=${c.value}`).join("; ");
	return {
		app,
		dataDir,
		headers: { ...headers, cookie },
		csrf: login.json().csrfToken as string,
	};
}

test("removes the proxy pages, assets and API routes", async () => {
	const f = await fixture();
	for (const url of [
		"/integrations/qbittorrent",
		"/integrations/qbittorrent/",
		"/integrations/qbittorrent/app.js",
		"/integrations/qbittorrent/api/v2/app/version",
		"/api/integrations/qbittorrent",
	])
		expect((await f.app.inject({ url, headers: f.headers })).statusCode).toBe(
			404,
		);
});
