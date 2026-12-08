import { expect, test, vi } from "vitest";
import { SourceRequestGate } from "../../../../src/modules/acquisition/sources/infrastructure/request-gate.js";
import {
	jackettConnectionKey,
	jackettIndexerKey,
	sourceOriginKey,
} from "../../../../src/modules/acquisition/sources/infrastructure/request-keys.js";

test("in-memory request gate enforces cooldown deadlines across keys and expires them cleanly", async () => {
	let now = 1000;
	const connection = jackettConnectionKey("http://jackett:9117");
	const indexer = jackettIndexerKey("http://jackett:9117", "example");
	const gate = new SourceRequestGate(0, () => now);
	gate.cooldown(connection, 10_000);
	gate.cooldown(indexer, 12_000);
	gate.cooldown(connection, 8000);
	const operation = vi.fn(async () => "fetched");
	await expect(
		gate.runMany(
			[connection, indexer],
			new AbortController().signal,
			operation,
		),
	).rejects.toMatchObject({
		code: "rate_limited",
		retryAt: 12_000,
	});
	expect(operation).not.toHaveBeenCalled();
	now += 11_000;
	await expect(
		gate.runMany(
			[connection, indexer],
			new AbortController().signal,
			operation,
		),
	).resolves.toBe("fetched");
	expect(operation).toHaveBeenCalledTimes(1);
});

test("distinct origin buckets maintain independent in-memory cooldowns", async () => {
	let now = 1000;
	const throttled = sourceOriginKey("https://throttled.example/feed");
	const healthy = sourceOriginKey("https://healthy.example/feed");
	const gate = new SourceRequestGate(0, () => now);
	gate.cooldown(throttled, 5000);
	await expect(
		gate.run(throttled, new AbortController().signal, async () => "blocked"),
	).rejects.toMatchObject({ code: "rate_limited", retryAt: 5000 });
	await expect(
		gate.run(healthy, new AbortController().signal, async () => "ok"),
	).resolves.toBe("ok");
	now = 5000;
	await expect(
		gate.run(throttled, new AbortController().signal, async () => "recovered"),
	).resolves.toBe("recovered");
});
