import { parseRetryAfterMs } from "../../../../shared/time.js";

/** HTTP Retry-After supports either delay seconds or an absolute HTTP date. */
export function sourceRetryAt(value: unknown, now = Date.now()): number {
	return parseRetryAfterMs(value, now, 60_000);
}
