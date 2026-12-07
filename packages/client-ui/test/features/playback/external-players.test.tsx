// @vitest-environment happy-dom
import { HashRouter } from "react-router";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DesktopExternalPlayerSettings } from "../../../../../apps/desktop/src/renderer/settings/external-player-settings.js";
import { WebExternalPlayerSettings } from "../../../../../apps/web/src/settings/external-player-settings.js";
import * as playbackApi from "../../../src/features/playback/player/api.js";
import { PlaybackActionsMenu } from "../../../src/features/playback/player/components/external-player-menu.js";
import * as resourceApi from "../../../src/features/resources/resource-access/api.js";
import {
	detectClientPlatform,
	externalPlayerPolicy,
	presetsForPlatform,
} from "../../../src/features/settings/external-player-policy.js";
import { useExternalPlayers } from "../../../src/features/settings/hooks/use-external-players.js";
import {
	buildPlayerUrl,
	readCustomPlayers,
	validPlayerTemplate,
} from "../../../src/features/settings/web-external-players.js";
import type {
	CommandPlayer,
	ExternalPlayerHost,
} from "../../../src/shared/platform.js";
import { openPlayer, testPlatform } from "../../setup.js";
import "../../../src/shared/i18n.js";
import {
	act,
	cleanup,
	fireEvent,
	render,
	renderHook,
	screen,
	waitFor,
} from "../../support/query-test-utils.js";

const file = {
	file: {
		kind: "file" as const,
		id: "file_123",
		parentId: "root",
		name: "Episode.mp4",
		sizeBytes: 10,
		modifiedAt: "date",
		mimeType: "video/mp4",
	},
	originalMediaUrl: "/api/media/file_123",
};
beforeEach(() => {
	vi.stubGlobal(
		"fetch",
		vi.fn().mockImplementation(
			() =>
				new Response(
					JSON.stringify({
						url: "/api/media/file_123?access_token=test-token",
						expiresAt: Date.now() + 86400000,
					}),
					{ headers: { "content-type": "application/json" } },
				),
		),
	);
	localStorage.clear();
	openPlayer.mockClear();
	vi.spyOn(resourceApi, "getFile").mockResolvedValue(file);
	vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Macintosh");
	vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	localStorage.clear();
});

test.each([
	[
		{ userAgent: "Macintosh", platform: "MacIntel", maxTouchPoints: 0 },
		"macos",
		["IINA", "Infuse"],
	],
	[{ userAgent: "Linux X11" }, "linux", []],
	[{ userAgent: "Windows NT 10.0" }, "windows", []],
	[
		{ userAgent: "Linux Android" },
		"android",
		["VLC", "MX Player", "mpv-android"],
	],
	[{ userAgent: "iPhone" }, "ios", ["Infuse", "VLC", "Outplayer"]],
	[
		{ userAgent: "Macintosh", platform: "MacIntel", maxTouchPoints: 5 },
		"ios",
		["Infuse", "VLC", "Outplayer"],
	],
	[{ userAgent: "unrecognized" }, "unknown", []],
] as const)(
	"detects platform and filters presets for %j",
	(client, platform, names) => {
		expect(detectClientPlatform(client)).toBe(platform);
		expect(presetsForPlatform(platform).map((p) => p.name)).toEqual(names);
	},
);

test("all presets are valid and Android receives the original URL and media type", () => {
	for (const preset of externalPlayerPolicy.presets)
		expect(validPlayerTemplate(preset.template)).toBe(true);
	const template =
		presetsForPlatform("android").find((p) => p.id === "mpv-android")
			?.template ?? "";
	expect(
		buildPlayerUrl(
			template,
			"https://example.test/api/media/file_123",
			"video/x-matroska",
		),
	).toBe(
		"intent:https://example.test/api/media/file_123#Intent;action=android.intent.action.VIEW;package=is.xyz.mpv;type=video/x-matroska;end",
	);
});

test("substitution preserves reserved characters without recursively expanding the URL", () => {
	const media = "https://example.test/api/media/id?a=1&b=%25";
	const result = buildPlayerUrl(
		"infuse://x-callback-url/play?url={urlEncoded}",
		media,
		"video/mp4",
	);
	expect(new URL(result).searchParams.get("url")).toBe(media);
	const outplayer = presetsForPlatform("ios").find((p) => p.id === "outplayer");
	expect(
		new URL(
			buildPlayerUrl(outplayer?.template ?? "", media, "video/mp4"),
		).searchParams.get("url"),
	).toBe(media);
	expect(buildPlayerUrl("mpv://{url}", media, "video/mp4")).toBe(
		`mpv://${media}`,
	);
	expect(
		buildPlayerUrl(
			"intent:{url}#Intent;type={mimeType};end",
			media,
			"video/mp4;evil",
		),
	).toContain("type=video/*;end");
});

test.each([
	"javascript:{url}",
	"data:{url}",
	"file://{url}",
	"https://example.test/{url}",
	"custom://constant",
	"custom://{unknown}",
	"custom://{url}\nnext",
	"custom://{urlEncoded}{oops}",
])("rejects unsafe or malformed template %s", (template) => {
	expect(validPlayerTemplate(template)).toBe(false);
});

test("rejects malformed and duplicate persisted entries without overwriting them", () => {
	const raw = JSON.stringify([
		{ id: "custom:1", name: "Bad", template: "javascript:{url}" },
	]);
	localStorage.setItem(externalPlayerPolicy.storageKey, raw);
	expect(() => readCustomPlayers(localStorage)).toThrow();
	expect(localStorage.getItem(externalPlayerPolicy.storageKey)).toBe(raw);
	const entry = { id: "custom:1", name: "Test", template: "test://{url}" };
	localStorage.setItem(
		externalPlayerPolicy.storageKey,
		JSON.stringify([entry, entry]),
	);
	expect(() => readCustomPlayers(localStorage)).toThrow();
});

test("Settings adds and deletes persistent custom players, updating mounted consumers", async () => {
	const consumer = renderHook(useExternalPlayers);
	const view = render(<WebExternalPlayerSettings />);
	fireEvent.change(screen.getByLabelText("Player name"), {
		target: { value: "My player" },
	});
	fireEvent.change(screen.getByLabelText("URL template"), {
		target: { value: "myplayer://open?url={urlEncoded}" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Add player" }));
	await screen.findByText("My player");
	expect(screen.getByLabelText<HTMLInputElement>("URL template").value).toBe(
		"",
	);
	expect(consumer.result.current.custom).toHaveLength(1);
	expect(readCustomPlayers(localStorage)[0]?.name).toBe("My player");
	view.unmount();
	render(<WebExternalPlayerSettings />);
	expect(screen.getByText("My player")).toBeTruthy();
	fireEvent.click(screen.getByRole("button", { name: "Delete My player" }));
	await waitFor(() => expect(consumer.result.current.custom).toHaveLength(0));
	expect(readCustomPlayers(localStorage)).toEqual([]);
});

test("storage events refresh consumers and failed writes keep the existing data", async () => {
	const consumer = renderHook(useExternalPlayers);
	const entry = { id: "custom:1", name: "Test", template: "test://{url}" };
	localStorage.setItem(
		externalPlayerPolicy.storageKey,
		JSON.stringify([entry]),
	);
	act(() =>
		window.dispatchEvent(
			new StorageEvent("storage", { key: externalPlayerPolicy.storageKey }),
		),
	);
	expect(consumer.result.current.custom).toEqual([
		{ ...entry, kind: "url-template" },
	]);
	const storage = window.localStorage;
	vi.spyOn(window, "localStorage", "get").mockReturnValue({
		getItem: storage.getItem.bind(storage),
		length: storage.length,
		clear: storage.clear.bind(storage),
		key: storage.key.bind(storage),
		removeItem: storage.removeItem.bind(storage),
		setItem: () => {
			throw new Error("Quota");
		},
	} as Storage);
	await expect(consumer.result.current.remove(entry.id)).rejects.toThrow();
	expect(consumer.result.current.custom).toEqual([
		{ ...entry, kind: "url-template" },
	]);
});

const commandPlayer: CommandPlayer = {
	kind: "command",
	id: "player:1",
	name: "mpv",
	executable: "/usr/bin/mpv",
	args: ["--", "{url}"],
};

function commandHost(
	player: CommandPlayer = commandPlayer,
): ExternalPlayerHost {
	return {
		mode: "command",
		list: () => ({
			presets: player.id.startsWith("preset:") ? [player] : [],
			custom: player.id.startsWith("preset:") ? [] : [player],
			error: false,
		}),
		validate: () => null,
		add: vi.fn(async () => {}),
		remove: vi.fn(async () => {}),
		describe: (entry) =>
			entry.kind === "command" ? entry.executable : entry.template,
		launch: vi.fn(async () => {}),
		subscribe: () => () => {},
	};
}

test("command settings edits an executable and one argument per line", async () => {
	const host = commandHost();
	const add = vi.mocked(host.add);
	vi.spyOn(testPlatform, "externalPlayers", "get").mockReturnValue(host);
	render(
		<DesktopExternalPlayerSettings
			chooseExecutable={async () => "/usr/bin/mpv"}
		/>,
	);
	fireEvent.change(screen.getByLabelText("Player name"), {
		target: { value: "My mpv" },
	});
	fireEvent.change(screen.getByLabelText("Executable"), {
		target: { value: "mpv" },
	});
	fireEvent.change(screen.getByLabelText("Arguments"), {
		target: { value: "--no-terminal\n{url}\n" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Add player" }));
	await waitFor(() =>
		expect(add).toHaveBeenCalledWith({
			kind: "command",
			name: "My mpv",
			executable: "mpv",
			args: ["--no-terminal", "{url}"],
		}),
	);
});

test("command settings fills the executable from the native picker", async () => {
	const host = commandHost();
	vi.spyOn(testPlatform, "externalPlayers", "get").mockReturnValue(host);
	render(
		<DesktopExternalPlayerSettings
			chooseExecutable={async () => "/usr/bin/mpv"}
		/>,
	);
	fireEvent.click(screen.getByRole("button", { name: "Choose executable" }));
	await waitFor(() =>
		expect(
			(screen.getByLabelText("Executable") as HTMLInputElement).value,
		).toBe("/usr/bin/mpv"),
	);
	fireEvent.change(screen.getByLabelText("Player name"), {
		target: { value: "Picked player" },
	});
	fireEvent.change(screen.getByLabelText("Arguments"), {
		target: { value: "{url}" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Add player" }));
	await waitFor(() =>
		expect(host.add).toHaveBeenCalledWith({
			kind: "command",
			name: "Picked player",
			executable: "/usr/bin/mpv",
			args: ["{url}"],
		}),
	);
});

test("command menu launches a detected preset without a scheme anchor", async () => {
	const preset: CommandPlayer = { ...commandPlayer, id: "preset:mpv" };
	const host = commandHost(preset);
	const launch = vi.mocked(host.launch);
	vi.spyOn(testPlatform, "externalPlayers", "get").mockReturnValue(host);
	render(<PlaybackActionsMenu fileId="file_123" />, { wrapper: HashRouter });
	fireEvent.click(
		screen.getByRole("button", { name: "More playback options" }),
	);
	fireEvent.click(await screen.findByRole("menuitem", { name: "Media link" }));
	fireEvent.click(
		await screen.findByRole("menuitem", { name: "Open in external player" }),
	);
	const item = await screen.findByRole("menuitem", { name: "mpv" });
	expect(item.getAttribute("href")).toBeNull();
	fireEvent.click(item);
	await waitFor(() =>
		expect(launch).toHaveBeenCalledWith(preset, {
			url: `${window.location.origin}/api/media/file_123?access_token=test-token`,
			mimeType: "video/mp4",
		}),
	);
});

test("every playback menu item carries a leading icon", async () => {
	render(
		<PlaybackActionsMenu
			fileId="file_123"
			onOptions={() => {}}
			onRetry={() => {}}
		/>,
		{ wrapper: HashRouter },
	);
	fireEvent.click(
		screen.getByRole("button", { name: "More playback options" }),
	);
	fireEvent.click(await screen.findByRole("menuitem", { name: "Media link" }));
	fireEvent.click(
		await screen.findByRole("menuitem", { name: "Open in external player" }),
	);
	await screen.findByRole("menuitem", { name: "IINA" });
	for (const item of screen.getAllByRole("menuitem"))
		expect(item.querySelector("svg"), item.textContent ?? "").not.toBeNull();
});

test("managing custom players opens Playback settings through the desktop router", async () => {
	const originalUrl = window.location.href;
	try {
		render(<PlaybackActionsMenu fileId="file_123" />, { wrapper: HashRouter });
		fireEvent.click(
			screen.getByRole("button", { name: "More playback options" }),
		);
		fireEvent.click(
			await screen.findByRole("menuitem", { name: "Media link" }),
		);
		fireEvent.click(
			await screen.findByRole("menuitem", { name: "Open in external player" }),
		);
		fireEvent.click(
			await screen.findByRole("menuitem", { name: "Manage custom players" }),
		);
		await waitFor(() =>
			expect(window.location.hash).toBe("#/settings?section=playback"),
		);
	} finally {
		cleanup();
		window.history.replaceState(null, "", originalUrl);
	}
});

test("menu prepares native anchors for detected presets and custom players without progress writes", async () => {
	localStorage.setItem(
		externalPlayerPolicy.storageKey,
		JSON.stringify([
			{ id: "custom:1", name: "My player", template: "custom://{urlEncoded}" },
		]),
	);
	const open = vi.spyOn(playbackApi, "openPlaybackSession");
	const save = vi.spyOn(playbackApi, "savePlaybackProgress");
	render(<PlaybackActionsMenu fileId="file_123" />, { wrapper: HashRouter });
	expect(resourceApi.getFile).not.toHaveBeenCalled();
	fireEvent.click(
		screen.getByRole("button", { name: "More playback options" }),
	);
	fireEvent.click(await screen.findByRole("menuitem", { name: "Media link" }));
	fireEvent.click(
		await screen.findByRole("menuitem", { name: "Open in external player" }),
	);
	const item = await screen.findByRole("menuitem", { name: "IINA" });
	await waitFor(() =>
		expect(item.getAttribute("href")).toBe(
			`iina://open?url=${encodeURIComponent(`${window.location.origin}/api/media/file_123?access_token=test-token`)}`,
		),
	);
	expect(
		screen.getByRole("menuitem", { name: "My player" }).getAttribute("href"),
	).toBe(
		`custom://${encodeURIComponent(`${window.location.origin}/api/media/file_123?access_token=test-token`)}`,
	);
	expect(screen.queryByRole("menuitem", { name: "MX Player" })).toBeNull();
	fireEvent.click(item);
	expect(openPlayer).toHaveBeenCalledWith(
		`iina://open?url=${encodeURIComponent(`${window.location.origin}/api/media/file_123?access_token=test-token`)}`,
	);
	expect(open).not.toHaveBeenCalled();
	expect(save).not.toHaveBeenCalled();
});

test("failed media validation disables handoff and retry rechecks access", async () => {
	vi.mocked(resourceApi.getFile).mockResolvedValue({
		...file,
		originalMediaUrl: "https://evil.test/media",
	});
	render(<PlaybackActionsMenu fileId="file_123" />, { wrapper: HashRouter });
	fireEvent.click(
		screen.getByRole("button", { name: "More playback options" }),
	);
	fireEvent.click(await screen.findByRole("menuitem", { name: "Media link" }));
	fireEvent.click(
		await screen.findByRole("menuitem", { name: "Open in external player" }),
	);
	await screen.findByRole("menuitem", { name: "Retry" });
	expect(
		screen.getByRole("menuitem", { name: "IINA" }).getAttribute("href"),
	).toBeNull();
	vi.mocked(resourceApi.getFile).mockResolvedValue(file);
	fireEvent.click(screen.getByRole("menuitem", { name: "Retry" }));
	await waitFor(() =>
		expect(
			screen.getByRole("menuitem", { name: "IINA" }).getAttribute("href"),
		).toContain("iina://"),
	);
});
