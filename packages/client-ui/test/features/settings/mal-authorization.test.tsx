// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from "vitest";
import { MalAuthorization } from "../../../src/features/anime/tracking/mal-authorization.js";
import { testPlatform } from "../../setup.js";
import {
	cleanup,
	fireEvent,
	render,
	screen,
} from "../../support/query-test-utils.js";

afterEach(() => {
	cleanup();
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
	const redirectUri = "https://example.org/mal-callback.html";
	fireEvent.change(screen.getByLabelText("App Redirect URL"), {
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
	const field = screen.getByLabelText(/Waiting for authorization/);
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
	expect(screen.queryByLabelText(/Waiting for authorization/)).toBeNull();
});
