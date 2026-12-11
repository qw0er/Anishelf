import { millisecondsInMinute } from "date-fns/constants";
import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function subscribe(listener: () => void) {
	listeners.add(listener);
	timer ??= setInterval(() => {
		for (const notify of listeners) notify();
	}, millisecondsInMinute);
	return () => {
		listeners.delete(listener);
		if (listeners.size === 0) {
			clearInterval(timer);
			timer = undefined;
		}
	};
}

function currentMinute() {
	return Math.floor(Date.now() / millisecondsInMinute);
}

/** Refresh mounted timestamps using one shared timer. */
export function useMinuteClock(): number {
	useSyncExternalStore(subscribe, currentMinute);
	return Date.now();
}
