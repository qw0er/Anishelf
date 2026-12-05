import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { createHttpApp } from "../../../../src/app/bootstrap/http.js";
import { createResourcesModule } from "../../../../src/modules/resources/create.js";
import { SettingsApplication } from "../../../../src/modules/system/configuration/application/settings.js";
import { createSystemModule } from "../../../../src/modules/system/create.js";
import { registerSystemHttp } from "../../../../src/modules/system/http.js";

const logger = pino({ enabled: false });
const cleanup: Array<() => Promise<unknown>> = [];
afterEach(async () => {
	for (const close of cleanup.splice(0).reverse()) await close();
});
async function fixture() {
	const directory = await mkdtemp(
		join(tmpdir(), "anishelf-settings-ownership-"),
	);
	cleanup.push(() => rm(directory, { recursive: true, force: true }));
	const root = join(directory, "media");
	const other = join(directory, "other");
	await mkdir(root);
	await mkdir(other);
	const system = await createSystemModule({
		ANISHELF_DATA_DIR: join(directory, "data"),
		ANISHELF_INITIAL_RESOURCE_ROOTS: root,
	});
	const resources = await createResourcesModule({ system: system.api, logger });
	cleanup.push(() => resources.close());
	await resources.api.cancelScan();
	return { system, resources, root, other };
}

test("System settings HTTP updates media settings while Resources reserves its scan gate", async () => {
	const { system, resources, root, other } = await fixture();
	const app = createHttpApp({
		config: system.api.deployment,
		logger,
		registrations: [
			(app) => registerSystemHttp(app, system.api, resources.api),
		],
		closeDependencies: async () => {},
	});
	cleanup.push(() => app.close());
	let release: () => void = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	const pending = resources.api.applySettingsChange({}, async () => {
		await gate;
		return system.api.patchSettings({});
	});
	const headers = { host: "127.0.0.1:3000" };
	try {
		const response = await app.inject({
			method: "PUT",
			url: "/api/settings",
			headers,
			payload: {
				resourceRoots: [root],
				titleDisplayPreference: "chinese",
			},
		});
		expect(response.statusCode).toBe(200);
		expect(response.json()).toMatchObject({
			resourceRoots: [root],
			titleDisplayPreference: "chinese",
		});
		const selection = await app.inject({
			method: "PUT",
			url: "/api/transcode-profiles/selection",
			headers,
			payload: { profileId: "builtin:fast" },
		});
		expect(selection.statusCode).toBe(200);
		const duplicateWrite = await app.inject({
			method: "PUT",
			url: "/api/settings",
			headers,
			payload: { defaultTranscodeProfileId: "builtin:fast" },
		});
		expect(duplicateWrite.statusCode).toBe(400);

		const webUi = await app.inject({
			method: "PUT",
			url: "/api/settings",
			headers,
			payload: { qbittorrentWebUiUrl: "https://downloads.example.com/" },
		});
		expect(webUi.statusCode).toBe(200);
		expect(webUi.json()).toMatchObject({
			resourceRoots: [root],
			qbittorrentWebUiUrl: "https://downloads.example.com/",
		});
		const rejected = await app.inject({
			method: "PUT",
			url: "/api/settings",
			headers,
			payload: { resourceRoots: [other] },
		});
		expect(rejected.statusCode).toBe(409);
		expect(rejected.json().error).toMatchObject({ code: "SETTINGS_BUSY" });
		expect(system.api.settings.resourceRoots).toEqual([root]);
		const profile = await app.inject({
			method: "GET",
			url: "/api/transcode-profiles",
			headers,
		});
		expect(profile.statusCode).toBe(200);
		expect(profile.json()).toMatchObject({
			selectedProfileId: "builtin:fast",
			selectionAvailable: true,
		});
	} finally {
		release();
		await pending;
	}
});

test("a media settings patch does not restore a stale root or overwrite concurrent profile selection", async () => {
	const { system, resources, root, other } = await fixture();
	const settings = new SettingsApplication(system.api, resources.api, logger);
	// All writes enqueue before persistence completes; the media patch observes the old root.
	const rootWrite = system.api.patchSettings({ resourceRoots: [other] });
	const profileWrite = system.api.selectTranscodeProfile("builtin:fast");
	const titlePreferenceWrite = settings.updateSettings({
		resourceRoots: [root],
		titleDisplayPreference: "english",
	});
	const webUiWrite = settings.updateSettings({
		qbittorrentWebUiUrl: "https://downloads.example.com/",
	});
	await Promise.all([
		rootWrite,
		profileWrite,
		titlePreferenceWrite,
		webUiWrite,
	]);
	expect(system.api.settings).toMatchObject({
		resourceRoots: [other],
		titleDisplayPreference: "english",
		defaultTranscodeProfileId: "builtin:fast",
		qbittorrentWebUiUrl: "https://downloads.example.com/",
	});
});

test("transcode YAML applies live after validation and preserves disk edits on conflict", async () => {
	const { system, resources } = await fixture();
	const app = createHttpApp({
		config: system.api.deployment,
		logger,
		registrations: [(app) => system.registerHttp(app, resources.api)],
		closeDependencies: async () => {},
	});
	cleanup.push(() => app.close());
	const headers = { host: "127.0.0.1:3000" };
	const path = "/api/transcode-profiles";
	const url = `${path}/yaml`;
	const filename = join(
		system.api.deployment.dataDir,
		"transcode-profiles.yaml",
	);
	const initial = (await app.inject({ url, headers })).json();
	expect(initial).toMatchObject({
		exists: false,
		content: "version: 2\nprofiles: []\n",
	});
	const content = [
		"# Keep this comment",
		"version: 2",
		"profiles:",
		"  - id: custom:copy",
		"    name: Copy",
		"    description: Copy both streams.",
		"    container: matroska",
		"    video: { encoder: copy }",
		"    audio: { encoder: copy }",
		"",
	].join("\r\n");
	const apply = (content: string, revision: string) =>
		app.inject({ method: "PUT", url, headers, payload: { content, revision } });
	const invalid = await app.inject({
		method: "POST",
		url: `${url}/validate`,
		headers,
		payload: { content: content.replace("matroska", "invalid") },
	});
	expect(invalid.json()).toMatchObject({
		status: "invalid",
		detail: expect.stringContaining("/profiles/0/container at line 7"),
	});
	await expect(readFile(filename)).rejects.toMatchObject({ code: "ENOENT" });

	const saved = await apply(content, initial.revision);
	expect(saved.statusCode).toBe(200);
	expect(saved.json()).toMatchObject({ status: "applied" });
	expect(await readFile(filename, "utf8")).toBe(content);
	const catalog = (await app.inject({ url: path, headers })).json();
	expect(catalog.profiles).toContainEqual(
		expect.objectContaining({ id: "custom:copy", name: "Copy" }),
	);

	const rejected = await apply(
		"version: 2\nprofiles: [",
		saved.json().revision,
	);
	expect(rejected.json()).toMatchObject({ status: "invalid" });
	expect(await readFile(filename, "utf8")).toBe(content);

	const external = content.replace("name: Copy", "name: External");
	await writeFile(filename, external);
	const stale = await apply(content, saved.json().revision);
	expect(stale.statusCode).toBe(409);
	expect(stale.json()).toMatchObject({
		error: { code: "PROFILE_FILE_CHANGED" },
	});
	expect(await readFile(filename, "utf8")).toBe(external);
	expect(
		system.api.transcodeProfiles.find(({ id }) => id === "custom:copy")?.name,
	).toBe("Copy");

	const opened = (await app.inject({ url, headers })).json();
	expect(opened.content).toBe(external);
	expect((await apply(opened.content, opened.revision)).json()).toMatchObject({
		status: "applied",
	});
	expect(
		system.api.transcodeProfiles.find(({ id }) => id === "custom:copy")?.name,
	).toBe("External");
});
