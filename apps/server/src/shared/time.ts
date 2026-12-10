/** Convert Unix epoch seconds (or fractional seconds) to integer epoch milliseconds. */
export function secondsToMs(seconds: number): number {
	return Math.trunc(seconds * 1000);
}

/** Check whether a value is a non-negative safe integer epoch millisecond timestamp. */
export function isValidEpochMs(value: unknown): value is number {
	return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

/** Parse a date/time string into non-negative integer epoch milliseconds, or null if invalid. */
export function parseDateMs(value: string | null | undefined): number | null {
	if (!value) return null;
	const parsed = Date.parse(value);
	return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

/**
 * Parse an HTTP Retry-After header (delay seconds or HTTP-date) into an epoch ms timestamp
 * clamped to at least `now` (falling back to `now + fallbackDelayMs`).
 */
export function parseRetryAfterMs(
	value: unknown,
	now = Date.now(),
	fallbackDelayMs = 60_000,
): number {
	const header = typeof value === "string" ? value.trim() : "";
	if (!header) return now + fallbackDelayMs;
	if (/^\d+(?:\.\d+)?$/.test(header)) {
		return now + Math.ceil(Number(header) * 1000);
	}
	const parsed = parseDateMs(header);
	return parsed !== null ? Math.max(now, parsed) : now + fallbackDelayMs;
}
