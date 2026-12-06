import { AsyncLocalStorage } from "node:async_hooks";

export const sourceRequestObservation = new AsyncLocalStorage<{
	httpRequests: number;
	pageRequests: number;
	cacheHits: number;
	queueWaitMs: number;
	httpDurationMs: number;
}>();
