import pino from "pino";
import { expect, test } from "vitest";
import { SourceContext } from "../../../../src/modules/acquisition/sources/application/context.js";
import { SourceScheduler } from "../../../../src/modules/acquisition/sources/application/scheduler.js";
import { SourceError } from "../../../../src/modules/acquisition/sources/domain/model.js";
import { JackettIndexerHealth } from "../../../../src/modules/acquisition/sources/jackett/indexer-health.js";
import { jackettPolicy } from "../../../../src/modules/acquisition/sources/jackett/policy.js";

const logger = pino({ level: "silent" });

test("a pending Jackett connection leaves capacity for independent feeds", async () => {
	const context = new SourceContext({ logger });
	const first = Promise.withResolvers<void>();
	const scanned: string[] = [];
	const sources = ["jackett-1", "jackett-2", "jackett-3", "rss-1", "rss-2"];
	const scheduler = new SourceScheduler(
		context,
		logger,
		() => sources,
		(id) => ({
			id,
			nextAttemptAt: 0,
			...(id.startsWith("jackett") ? { connection: "jackett" } : {}),
		}),
		async (id) => {
			scanned.push(id);
			if (id === "jackett-1") await first.promise;
		},
	);
	scheduler.start();
	try {
		await expect.poll(() => scanned).toEqual(["jackett-1", "rss-1", "rss-2"]);
		sources.splice(sources.indexOf("jackett-2"), 1);
		first.resolve();
		await expect.poll(() => scanned.at(-1)).toBe("jackett-3");
		expect(scanned).not.toContain("jackett-2");
	} finally {
		first.resolve();
		context.shutdown.abort();
		await scheduler.close();
	}
});

test("only consecutive failures across distinct sources cool an indexer", () => {
	let now = 0;
	const health = new JackettIndexerHealth(logger, () => now);
	const error = new SourceError("upstream_failure");
	for (let count = 0; count < 3; count++)
		health.failed("nyaasi", "first", error);
	expect(() => health.check("nyaasi")).not.toThrow();
	health.failed("nyaasi", "second", error);
	health.failed("nyaasi", "third", error);
	expect(() => health.check("other")).not.toThrow();
	expect(() => health.check("nyaasi")).toThrow(
		expect.objectContaining({ retryAt: jackettPolicy.indexerCooldownMs }),
	);
	now += jackettPolicy.indexerCooldownMs;
	expect(() => health.check("nyaasi")).not.toThrow();
	health.failed("nyaasi", undefined, error);
	expect(() => health.check("nyaasi")).toThrow(
		expect.objectContaining({ retryAt: now + jackettPolicy.indexerCooldownMs }),
	);
	now += jackettPolicy.indexerCooldownMs;
	health.succeeded("nyaasi");
	expect(() => health.check("nyaasi")).not.toThrow();
});
