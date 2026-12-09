export const clientStorageKeys = {
	theme: "anishelf:theme",
	language: "anishelf:language",
	playbackRate: "anishelf:playback-rate",
	playbackSubtitles: "anishelf:playback-subtitles",
	playbackSeekStep: "anishelf:playback-seek-step-ms",
	externalPlayers: "anishelf:external-players:v1",
	libraryFilters: "anishelf:anime-library:filters",
} as const;

// LEGACY_COMPAT(web-external-players-key): Previous dot-delimited localStorage key migrated by readCustomPlayers().
export const legacyExternalPlayersKey = "anishelf.external-players.v1";
