/** Browser-safe subtitle definitions; every format is declared once. */
const definitions = {
	vtt: {
		extension: ".vtt",
		mime: "text/vtt",
		prepared: "webvtt",
		styled: false,
		nativeCodec: "webvtt",
	},
	srt: {
		extension: ".srt",
		mime: "text/plain",
		prepared: "srt",
		styled: false,
		nativeCodec: "subrip",
	},
	ass: {
		extension: ".ass",
		mime: "text/plain",
		prepared: "ass",
		styled: true,
		nativeCodec: "ass",
	},
	ssa: {
		extension: ".ssa",
		mime: "text/plain",
		prepared: "ass",
		styled: true,
		nativeCodec: "ssa",
	},
} as const;
export type SubtitleFormat = keyof typeof definitions;
type PreparedSubtitleFormat = (typeof definitions)[SubtitleFormat]["prepared"];
export const subtitleFormats = Object.freeze(
	Object.keys(definitions) as SubtitleFormat[],
);
export const preparedSubtitleFormats = Object.freeze([
	...new Set(Object.values(definitions).map((value) => value.prepared)),
] as [PreparedSubtitleFormat, ...PreparedSubtitleFormat[]]);
export const subtitleMimeTypes = Object.freeze(
	Object.fromEntries(
		subtitleFormats.map((format) => [format, definitions[format].mime]),
	) as Record<SubtitleFormat, string>,
);
export const subtitleExtensionFormats: Readonly<
	Record<string, SubtitleFormat>
> = Object.freeze(
	Object.fromEntries(
		subtitleFormats.map((format) => [definitions[format].extension, format]),
	),
);
