// @vitest-environment happy-dom
import { MemoryRouter } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import type { ViewingState } from "../../../src/features/anime/tracking/use-viewing-state.js";
import { ViewingSummary } from "../../../src/features/anime/tracking/viewing-summary.js";
import * as api from "../../../src/shared/api/client.js";
import { toast } from "../../../src/shared/components/ui/toast.js";
import { queryClient } from "../../setup.js";
import "../../../src/shared/i18n.js";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "../../support/query-test-utils.js";
import { trackingProvider } from "../../support/tracking-fixture.js";

afterEach(() => {
	cleanup();
	queryClient.clear();
	vi.restoreAllMocks();
});

function baseState(overrides: Partial<ViewingState> = {}): ViewingState {
	return {
		visible: true,
		loading: false,
		refreshing: false,
		reconnect: false,
		disconnected: false,
		unmapped: true,
		sourceKey: "bangumi:anime:400602",
		snapshot: {
			provider: trackingProvider,
			accountId: "anilist:1",
			generation: "gen-1",
			state: "connected",
			fetchedAt: 1000,
			stale: false,
			refreshing: false,
			error: null,
			entry: null,
		},
		error: null,
		retry: vi.fn(),
		...overrides,
	};
}

test("allows manual binding from recommendations with episode offset when unmapped", async () => {
	vi.spyOn(toast, "add").mockReturnValue("saved");
	const request = vi
		.spyOn(api, "request")
		.mockImplementation(async (path, method, _options, body) => {
			if (
				path === "/api/tracking/bindings/bangumi%3Aanime%3A400602" &&
				method === "GET"
			) {
				return {
					binding: {
						mode: "unmapped",
						sourceKey: "bangumi:anime:400602",
						targetProvider: "anilist",
						targetMediaId: null,
						targetTitle: null,
						episodeOffset: 0,
					},
					recommendations: [
						{
							mediaId: "anilist:anime:154587",
							provider: "anilist",
							id: "154587",
							title: "Frieren",
							year: 2023,
							format: "TV",
							episodeCount: 28,
							coverUrl: null,
							episodeOffset: 12,
							datasets: ["bangumi-ext-linker"],
							hopCount: 1,
						},
					],
				};
			}
			if (
				path === "/api/tracking/bindings/bangumi%3Aanime%3A400602" &&
				method === "PUT"
			) {
				return {
					binding: {
						mode: "manual",
						sourceKey: "bangumi:anime:400602",
						targetProvider: "anilist",
						targetMediaId: "anilist:anime:154587",
						targetTitle: "Frieren",
						episodeOffset:
							(body as { episodeOffset?: number })?.episodeOffset ?? 0,
					},
					recommendations: [],
				};
			}
			throw new Error(`Unexpected request ${method} ${path}`);
		});

	render(
		<MemoryRouter>
			<ViewingSummary state={baseState()} />
		</MemoryRouter>,
	);

	expect(screen.getByText("Not linked to AniList")).toBeTruthy();
	fireEvent.click(screen.getByRole("button", { name: "Link" }));
	fireEvent.click(await screen.findByRole("button", { name: /Frieren/ }));
	fireEvent.click(screen.getByRole("button", { name: "Save binding" }));

	await waitFor(() =>
		expect(request).toHaveBeenCalledWith(
			"/api/tracking/bindings/bangumi%3Aanime%3A400602",
			"PUT",
			{},
			{ target: "anilist:anime:154587", episodeOffset: 12 },
		),
	);
});

test("shows Auto badge for automatic cross-provider match and allows opening binding dialog", () => {
	render(
		<MemoryRouter>
			<ViewingSummary
				state={baseState({
					unmapped: false,
					mediaId: "anilist:anime:154587",
					binding: {
						mode: "automatic",
						sourceKey: "bangumi:anime:400602",
						targetProvider: "anilist",
						targetMediaId: "anilist:anime:154587",
						targetTitle: "Frieren",
						episodeOffset: 0,
					},
				})}
			/>
		</MemoryRouter>,
	);

	expect(
		screen.getByRole("button", {
			name: "Manage tracking binding for AniList",
		}),
	).toBeTruthy();
	expect(screen.getByText("Auto")).toBeTruthy();
});

test("displays cross-provider progress using the source work's episode numbers", () => {
	const state = baseState({ unmapped: false, mediaId: "anilist:anime:154587" });
	if (!state.snapshot) throw new Error("Expected a tracking snapshot");
	render(
		<MemoryRouter>
			<ViewingSummary
				episodeCount={12}
				state={{
					...state,
					binding: {
						mode: "manual",
						sourceKey: "bangumi:anime:400602",
						targetProvider: "anilist",
						targetMediaId: "anilist:anime:154587",
						targetTitle: null,
						episodeOffset: 12,
					},
					snapshot: {
						...state.snapshot,
						entry: {
							id: "entry",
							mediaId: "anilist:anime:154587",
							progress: 15,
							status: "watching",
							updatedAt: 1000,
							episodeCount: 24,
							titles: ["Fixture"],
							format: "TV",
							year: 2023,
							coverUrl: null,
						},
					},
				}}
			/>
		</MemoryRouter>,
	);
	expect(screen.getByText("3 / 12")).toBeTruthy();
});
