import type { BuildInfo } from "@anishelf/contracts/http";
import pino from "pino";
import { afterEach, expect, test, vi } from "vitest";
import releaseCases from "../../../../../scripts/fixtures/stable-release-cases.json" with {
	type: "json",
};
import { UpdateChecker } from "../../../src/modules/system/updates/application.js";

const current: BuildInfo = {
	version: releaseCases.currentVersion,
	commit: "abc",
	channel: "stable",
	builtAt: null,
};
const logger = pino({ enabled: false });
const release = (version = "v1.10.0") =>
	Response.json({ tag_name: version, draft: false, prerelease: false });
afterEach(() => vi.useRealTimers());

test("compares semantic versions and deduplicates concurrent and cached checks", async () => {
	const fetcher = vi.fn<typeof fetch>().mockResolvedValue(release());
	const checker = new UpdateChecker(current, logger, fetcher);
	const [one, two] = await Promise.all([checker.check(), checker.check()]);
	expect(one.status).toBe("available");
	expect(two).toEqual(one);
	expect(await checker.check()).toEqual(one);
	expect(fetcher).toHaveBeenCalledTimes(1);
});

test.each(releaseCases.comparable)(
	"reports $tag as $status",
	async ({ tag, status }) => {
		const checker = new UpdateChecker(
			current,
			logger,
			vi.fn<typeof fetch>().mockResolvedValue(release(tag)),
		);
		expect((await checker.check()).status).toBe(status);
	},
);

test.each(["development", "testing", "prerelease"] as const)(
	"does not compare %s builds as stable",
	async (channel) => {
		const checker = new UpdateChecker(
			{ ...current, channel },
			logger,
			vi.fn<typeof fetch>().mockResolvedValue(release()),
		);
		expect((await checker.check()).status).toBe("uncomparable");
	},
);

test("distinguishes no release from upstream failure and backs off failures", async () => {
	const fetcher = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(new Response(null, { status: 404 }))
		.mockResolvedValue(new Response(null, { status: 403 }));
	vi.useFakeTimers();
	const checker = new UpdateChecker(current, logger, fetcher);
	expect(await checker.check()).toMatchObject({
		status: "no-release",
		latest: null,
	});
	vi.advanceTimersByTime(60 * 60 * 1000 - 1);
	expect(await checker.check()).toMatchObject({
		status: "no-release",
		latest: null,
	});
	expect(fetcher).toHaveBeenCalledTimes(1);
	vi.advanceTimersByTime(2);
	await expect(checker.check()).rejects.toThrow("403");
	await expect(checker.check()).rejects.toThrow("temporarily unavailable");
	expect(fetcher).toHaveBeenCalledTimes(2);
	vi.advanceTimersByTime(30_001);
	await expect(checker.check()).rejects.toThrow("403");
	expect(fetcher).toHaveBeenCalledTimes(3);
});

test("force check bypasses the 1-hour cache while respecting failure backoff and coalescing", async () => {
	let resolveSecond!: (value: Response) => void;
	const fetcher = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(release("v1.10.0"))
		.mockImplementationOnce(
			() =>
				new Promise<Response>((resolve) => {
					resolveSecond = resolve;
				}),
		)
		.mockResolvedValueOnce(new Response(null, { status: 503 }));
	vi.useFakeTimers();
	const checker = new UpdateChecker(current, logger, fetcher);
	const cached = await checker.check();
	expect(cached.latest?.version).toBe("v1.10.0");

	const forcedOne = checker.check({ force: true });
	const forcedTwo = checker.check({ force: true });
	expect(forcedTwo).toBe(forcedOne);
	resolveSecond(release("v1.11.0"));
	expect((await forcedOne).latest?.version).toBe("v1.11.0");
	expect(fetcher).toHaveBeenCalledTimes(2);

	await expect(checker.check({ force: true })).rejects.toThrow("503");
	await expect(checker.check({ force: true })).rejects.toThrow(
		"temporarily unavailable",
	);
	expect(fetcher).toHaveBeenCalledTimes(3);
});

test.each(releaseCases.rejected)(
	"rejects malformed or non-public stable releases",
	async (value) => {
		const checker = new UpdateChecker(
			current,
			logger,
			vi.fn<typeof fetch>().mockResolvedValue(Response.json(value)),
		);
		await expect(checker.check()).rejects.toThrow("Invalid stable release");
	},
);
