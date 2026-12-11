import type {
	IdMappingEdge,
	OfflineMappingCandidate,
	OfflineMappingResult,
} from "../domain/model.js";
import type { IdMappingStore } from "../ports.js";

const BRIDGE_PROVIDERS = new Set(["mal", "anidb", "anilist", "bangumi"]);

function candidateKey(
	id: string,
	season: number | null,
	episodeOffset: number | null,
): string {
	return `${id}\0${season ?? ""}\0${episodeOffset ?? ""}`;
}

export class IdMappingResolver {
	constructor(private readonly store: IdMappingStore) {}

	lookup(
		source: { provider: string; id: string },
		targetProvider: string,
	): OfflineMappingResult {
		if (!source.provider || !source.id || !targetProvider) {
			return { candidates: [], conflicted: false };
		}
		if (source.provider === targetProvider) {
			return {
				candidates: [
					{
						id: source.id,
						season: null,
						episodeOffset: null,
						episodeRanges: null,
						datasets: [],
						hopCount: 1,
						bridgeProvider: null,
					},
				],
				conflicted: false,
			};
		}

		const directEdges = this.store.findEdges(
			source.provider,
			source.id,
			targetProvider,
		);
		if (directEdges.length > 0) {
			return this.aggregate(
				directEdges.map((edge) => ({
					edge,
					hopCount: 1 as const,
					bridgeProvider: null,
				})),
			);
		}

		const visited = new Set<string>([`${source.provider}\0${source.id}`]);
		let frontier: { provider: string; id: string; firstBridge: string }[] = [];
		for (const hop of this.store.findEdges(source.provider, source.id)) {
			if (
				!BRIDGE_PROVIDERS.has(hop.targetProvider) ||
				hop.targetProvider === targetProvider
			) {
				continue;
			}
			const nodeKey = `${hop.targetProvider}\0${hop.targetId}`;
			if (visited.has(nodeKey)) continue;
			visited.add(nodeKey);
			frontier.push({
				provider: hop.targetProvider,
				id: hop.targetId,
				firstBridge: hop.targetProvider,
			});
		}

		for (const hopCount of [2, 3] as const) {
			if (!frontier.length) break;
			const hits: {
				edge: IdMappingEdge;
				hopCount: 2 | 3;
				bridgeProvider: string;
			}[] = [];
			const nextFrontier: typeof frontier = [];

			for (const node of frontier) {
				const edges = this.store.findEdges(node.provider, node.id);
				for (const edge of edges) {
					if (edge.targetProvider === targetProvider) {
						hits.push({
							edge,
							hopCount,
							bridgeProvider: node.firstBridge,
						});
						continue;
					}
					if (hopCount < 3 && BRIDGE_PROVIDERS.has(edge.targetProvider)) {
						const nextKey = `${edge.targetProvider}\0${edge.targetId}`;
						if (!visited.has(nextKey)) {
							visited.add(nextKey);
							nextFrontier.push({
								provider: edge.targetProvider,
								id: edge.targetId,
								firstBridge: node.firstBridge,
							});
						}
					}
				}
			}

			if (hits.length > 0) return this.aggregate(hits);
			frontier = nextFrontier;
		}

		return { candidates: [], conflicted: false };
	}

	private aggregate(
		entries: readonly {
			edge: IdMappingEdge;
			hopCount: 1 | 2 | 3;
			bridgeProvider: string | null;
		}[],
	): OfflineMappingResult {
		const merged = new Map<string, OfflineMappingCandidate>();
		for (const { edge, hopCount, bridgeProvider } of entries) {
			const key = candidateKey(edge.targetId, edge.season, edge.episodeOffset);
			const existing = merged.get(key);
			if (existing) {
				if (!existing.datasets.includes(edge.datasetId)) {
					existing.datasets.push(edge.datasetId);
				}
				if (!existing.episodeRanges && edge.episodeRanges) {
					existing.episodeRanges = edge.episodeRanges;
				}
				continue;
			}
			merged.set(key, {
				id: edge.targetId,
				season: edge.season,
				episodeOffset: edge.episodeOffset,
				episodeRanges: edge.episodeRanges,
				datasets: [edge.datasetId],
				hopCount,
				bridgeProvider,
			});
		}

		const candidates = [...merged.values()];
		const uniqueIds = new Set(candidates.map((candidate) => candidate.id));
		return {
			candidates,
			conflicted: uniqueIds.size > 1,
		};
	}
}
