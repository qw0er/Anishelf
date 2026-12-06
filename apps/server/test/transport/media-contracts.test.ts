import {
	mediaTimeMs,
	originalTimeline,
	sourceTimeMs,
} from "@anishelf/contracts/media";
import { expect, test } from "vitest";

test("source mapping survives an offset restart and nonzero media origin", () => {
	const timeline = {
		sourceOriginMs: 1200000,
		mediaOriginMs: 5000,
		sourceDurationMs: 1800000,
	};
	expect(sourceTimeMs(15000, timeline)).toBe(1210000);
	expect(mediaTimeMs(1210000, timeline)).toBe(15000);
	expect(sourceTimeMs(9999999, timeline)).toBe(1800000);
	expect(sourceTimeMs(1234, originalTimeline())).toBe(1234);
	expect(() => sourceTimeMs(Number.NaN, timeline)).toThrow(RangeError);
});
