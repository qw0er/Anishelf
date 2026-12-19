// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from "vitest";
import {
	automaticCallback,
	MalAuthorization,
} from "../../../src/features/anime/tracking/mal-authorization.js";
import { testPlatform } from "../../setup.js";
import {
	cleanup,
	fireEvent,
	render,
	screen,
} from "../../support/query-test-utils.js";

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});
test("MAL checks state before submitting a single PKCE grant", () => {
	const connect = vi.fn();
	render(
		<MalAuthorization
			busy={false}
			registration="https://myanimelist.net/apiconfig"
			connect={connect}
		/>,
	);
	fireEvent.click(screen.getByText("Advanced settings"));
	fireEvent.change(screen.getByLabelText("Callback mode"), {
		target: { value: "custom" },
	});
	const redirectUri = "https://example.org/mal-callback.html";
	fireEvent.change(screen.getByLabelText("Custom redirect URL"), {
		target: { value: redirectUri },
	});
	fireEvent.change(screen.getByLabelText("Client ID"), {
		target: { value: "app" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Authorize" }));
	const url = new URL(
		vi.mocked(testPlatform.openExternal).mock.calls[0]?.[0] ?? "",
	);
	expect(url.origin).toBe("https://myanimelist.net");
	expect(url.searchParams.get("code_challenge_method")).toBe("plain");
	const field = screen.getByLabelText(/Paste the authorization result/);
	const submit = screen.getByRole("button", { name: "Connect MyAnimeList" });
	fireEvent.change(field, { target: { value: "?code=test&state=wrong" } });
	fireEvent.click(submit);
	expect(connect).not.toHaveBeenCalled();
	fireEvent.change(field, {
		target: { value: `?code=test&state=${url.searchParams.get("state")}` },
	});
	fireEvent.click(submit);
	expect(connect).toHaveBeenCalledTimes(1);
	expect(JSON.parse(connect.mock.calls[0]?.[0])).toEqual({
		code: "test",
		clientId: "app",
		verifier: url.searchParams.get("code_challenge"),
		redirectUri,
	});
	expect(screen.queryByLabelText(/Paste the authorization result/)).toBeNull();
});
test.each([
	[true, "null", false, "http://127.0.0.1:38471/mal-callback.html"],
	[false, "http://192.168.0.2:3000", true, null],
	[false, "https://anime.example", false, null],
	[
		false,
		"https://anime.example",
		true,
		"https://anime.example/mal-callback.html",
	],
	[
		false,
		"http://127.0.0.1:5173",
		true,
		"http://127.0.0.1:5173/mal-callback.html",
	],
] as const)(
	"selects callback for %s %s %s",
	(desktop, origin, channel, expected) => {
		expect(automaticCallback(desktop, origin, channel)).toBe(expected);
	},
);
test("uses the published manual URL without BroadcastChannel", () => {
	vi.stubGlobal("BroadcastChannel", undefined);
	render(
		<MalAuthorization
			registration="https://myanimelist.net/apiconfig"
			busy={false}
			connect={vi.fn()}
		/>,
	);
	const pages = "https://qw0er.github.io/Anishelf/mal-callback.html";
	expect(screen.getByLabelText("App Redirect URL")).toHaveProperty(
		"value",
		pages,
	);
	expect(
		screen.queryByPlaceholderText("https://example.org/mal-callback.html"),
	).toBeNull();
	fireEvent.change(screen.getByLabelText("Client ID"), {
		target: { value: "example" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Authorize" }));
	const url = new URL(
		vi.mocked(testPlatform.openExternal).mock.calls[0]?.[0] ?? "",
	);
	expect(url.searchParams.get("redirect_uri")).toBe(pages);
	expect(screen.getByLabelText("Paste the authorization result")).toBeTruthy();
});
