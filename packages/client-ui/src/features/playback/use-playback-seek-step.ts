import { useState } from "react";
import { getClientRuntime } from "../../shared/api/connection.js";
import { clientStorageKeys } from "../../shared/storage-keys.js";

const seekStepKey = clientStorageKeys.playbackSeekStep;

export function usePlaybackSeekStep() {
	const { preferences } = getClientRuntime().platform;
	const [seekStepMs] = useState(() => {
		try {
			const saved = Number(preferences.getItem(seekStepKey));
			if (Number.isSafeInteger(saved) && saved > 0) return saved;
		} catch {
			console.warn("[playback] Could not read saved skip interval.");
		}
	});

	return {
		...(seekStepMs === undefined ? {} : { seekStepMs }),
		onSeekStepChange(stepMs: number) {
			try {
				preferences.setItem(seekStepKey, String(stepMs));
			} catch {
				console.warn("[playback] Could not save skip interval.");
			}
		},
	};
}
