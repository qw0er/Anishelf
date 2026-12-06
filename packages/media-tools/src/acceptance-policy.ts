export function normalizeMediaProfile(value: string): string {
	return value
		.toLowerCase()
		.replace(/^profile\s*/, "")
		.trim()
		.replace(/[ _]+/g, "-")
		.replace(/^aac-/, "")
		.replace(/^high(10|422|444)$/, "high-$1")
		.replace(/^main10$/, "main-10");
}

export function codecLevel(
	codec: string | null,
	level: number | null,
): number | null {
	if (level === null || level < 0) return null;
	if (codec === "h264" || codec === "vp9") return level / 10;
	if (codec === "hevc") return level / 30;
	if (codec === "av1") return 2 + Math.floor(level / 4) + (level % 4) / 10;
	return null;
}

/** Conservative muxing policy, not a browser compatibility verdict. */
export function canMux(
	container: string,
	codec: string | null,
	kind: "video" | "audio",
): boolean {
	if (!codec) return false;
	if (container === "matroska") return true;
	const codecs =
		container === "webm"
			? kind === "video"
				? ["vp8", "vp9", "av1"]
				: ["opus", "vorbis"]
			: kind === "video"
				? ["h264", "hevc", "av1", "vp9", "mpeg4"]
				: ["aac", "mp3", "ac3", "eac3", "alac", "opus", "flac"];
	return codecs.includes(codec);
}
