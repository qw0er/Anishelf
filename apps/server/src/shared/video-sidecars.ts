import { posix } from "node:path";
import { subtitleExtensionFormats } from "@anishelf/contracts/subtitles";

function stem(path: string) {
	return path.slice(0, -posix.extname(path).length);
}

interface ManifestPath {
	index: number;
	path: string;
}

export function matchVideoSidecars(
	files: readonly ManifestPath[],
	videos: readonly ManifestPath[],
) {
	const videosByStem = new Map<string, number[]>();
	for (const file of videos) {
		const key = stem(file.path);
		const matching = videosByStem.get(key) ?? [];
		matching.push(file.index);
		videosByStem.set(key, matching);
	}
	const sidecars = new Map<number, number[]>();
	for (const file of files) {
		if (
			!Object.hasOwn(
				subtitleExtensionFormats,
				posix.extname(file.path).toLowerCase(),
			)
		)
			continue;
		let key = stem(file.path);
		const directoryLength = key.lastIndexOf("/") + 1;
		while (key.length > directoryLength) {
			const matches = videosByStem.get(key);
			if (matches) {
				const index = matches[0];
				if (matches.length === 1 && index !== undefined) {
					const indices = sidecars.get(index) ?? [];
					indices.push(file.index);
					sidecars.set(index, indices);
				}
				break;
			}
			const dot = key.lastIndexOf(".");
			if (dot < directoryLength || dot === key.length - 1) break;
			key = key.slice(0, dot);
		}
	}
	return sidecars;
}
