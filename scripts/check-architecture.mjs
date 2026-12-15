import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { cruise } from "dependency-cruiser";

const require = createRequire(import.meta.url);
const rules = require("../.dependency-cruiser.cjs");
const sourceRoots = [
	"apps/server/src",
	"apps/web/src",
	"apps/desktop/src",
	"packages/anime-identification/src",
	"packages/client-ui/src",
	"packages/contracts/src",
	"packages/client-core/src",
	"packages/media-tools/src",
];

export async function checkArchitecture(baseDir = process.cwd()) {
	for (const relative of [
		"apps/server/src/modules",
		"apps/server/src/app/composition",
		"apps/server/src/queries",
		"apps/server/src/app/workflows",
		"packages/anime-identification/src",
		"packages/client-ui/src/features/anime",
	]) {
		const directory = join(baseDir, relative);
		let files;
		try {
			files = await readdir(directory, { recursive: true });
		} catch (error) {
			if (error.code === "ENOENT") continue;
			throw error;
		}
		for (const file of files) {
			const normalizedFile = file.split(sep).join("/");
			if (
				relative.endsWith("/modules") &&
				/^(?:anime(?:\/|\.ts$|$)|tracking\/application\/viewing\.ts$)|(?:^|\/)(?:external-works|anilist|bangumi|id-mapping|jackett|qbittorrent)(?:\/|\.ts$|$)/i.test(
					normalizedFile,
				)
			)
				throw new Error(`retired-backend-path: ${normalizedFile}`);
			if (!file.endsWith(".ts") && !file.endsWith(".tsx")) continue;
			const source = await readFile(join(directory, file), "utf8");
			if (
				relative.startsWith("apps/server/") &&
				/\b(?:AnimeApi|createAnimeModule|createExternalWorks)\b/.test(source)
			)
				throw new Error(`retired-backend-facade: ${relative}/${file}`);
			if (relative.endsWith("/composition")) {
				if (/^(?:anime|external-works)\.ts$/.test(normalizedFile))
					throw new Error(`retired-backend-path: ${normalizedFile}`);
				continue;
			}
			if (
				relative.endsWith("/modules") &&
				!/^acquisition\/(?:sources\/|torrent-clients\/)?(?:ports|public)\.ts$/.test(
					normalizedFile,
				) &&
				!/^(?:identity|tracking|metadata|catalog|identification)\/(?:application\/|domain\/|release-assessment\/|(?:ports|public|policy|defaults)\.ts$)/.test(
					normalizedFile,
				)
			)
				continue;
			if (/\b(?:anilist|bangumi|qbittorrent|jackett)\w*/i.test(source))
				throw new Error(
					`provider-independent-business: ${relative}/${file} contains provider-specific code`,
				);
		}
	}

	const result = await cruise(
		sourceRoots,
		{
			...rules.options,
			baseDir,
			ruleSet: rules,
			validate: true,
			outputType: "json",
		},
		{ bustTheCache: true },
	);
	const graph = JSON.parse(result.output);
	if ((graph.summary.environment.issues ?? []).length > 0)
		throw new Error(JSON.stringify(graph.summary.environment.issues));
	for (const root of sourceRoots) {
		if (!graph.modules.some((module) => module.source.startsWith(`${root}/`))) {
			throw new Error(`Architecture scan did not include ${root}.`);
		}
	}
	return graph;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const graph = await checkArchitecture();
	if (process.argv.includes("--json")) {
		console.log(JSON.stringify(graph.summary));
	} else {
		for (const violation of graph.summary.violations)
			console.error(
				`${violation.rule.name}: ${violation.from} -> ${violation.to}`,
			);
		console.log(
			`Checked ${graph.summary.totalCruised} modules and ${graph.summary.totalDependenciesCruised} dependencies.`,
		);
	}
	process.exitCode = graph.summary.error > 0 ? 1 : 0;
}
