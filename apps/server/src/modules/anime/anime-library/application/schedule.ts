import { workReference } from "@anishelf/contracts/references";
import type { Logger } from "pino";
import {
	isActiveViewing,
	type TrackingListSnapshot,
} from "../../external-works/tracking/public.js";
import type { ScheduleReader } from "../public.js";

interface Snapshot {
	rows?: Map<
		string,
		{ episode: number; airingAt: number; fetchedAt: number }[]
	>;
	fetchedAt?: number;
	revision: number | null;
	refreshing: boolean;
	failed: boolean;
	retryAt: number;
}

export class LibrarySchedule {
	private readonly cache = new Map<string, Snapshot>();
	constructor(
		private readonly read: ScheduleReader,
		private readonly logger: Logger,
	) {}
	lookup(list: TrackingListSnapshot, start: number, end: number) {
		const ids = [
			...new Set(
				list.entries
					.filter((entry) => isActiveViewing(entry.status))
					.map((entry) => entry.mediaId),
			),
		].sort();
		if (!ids.length) return;
		const groups = new Map<string, string[]>();
		for (const key of ids) {
			const provider = workReference(key).provider;
			if (!this.read.supports(provider)) continue;
			const group = groups.get(provider) ?? [];
			group.push(key);
			groups.set(provider, group);
		}
		if (!groups.size) return;
		const key = JSON.stringify([list.generation, start, end, ids]);
		let snapshot = this.cache.get(key);
		if (!snapshot) {
			if (this.cache.size >= 8) {
				const oldest = [...this.cache].find(([, item]) => !item.refreshing);
				if (!oldest) return;
				this.cache.delete(oldest[0]);
			}
			snapshot = {
				refreshing: false,
				failed: false,
				retryAt: 0,
				revision: null,
			};
			this.cache.set(key, snapshot);
		}
		const revision = list.provider.capabilities.supportsRefresh
			? list.fetchedAt
			: (list.refreshRevision ?? null);
		if (
			!snapshot.refreshing &&
			list.state === "connected" &&
			!list.refreshing &&
			(snapshot.revision !== revision || Date.now() >= snapshot.retryAt)
		) {
			snapshot.refreshing = true;
			snapshot.revision = revision;
			void this.refresh(snapshot, groups, start, end);
		}
		// Keep the polling flag consistent with the rows while local cards hydrate.
		return { ...snapshot };
	}
	private async refresh(
		snapshot: Snapshot,
		groups: Map<string, string[]>,
		start: number,
		end: number,
	) {
		try {
			const rows = new Map<
				string,
				{ episode: number; airingAt: number; fetchedAt: number }[]
			>();
			const fetchedAt = Date.now();
			for (const [provider, ids] of groups) {
				const items = await this.read.batch(provider, ids, start, end);
				for (const item of items) {
					const group = rows.get(item.mediaId) ?? [];
					group.push({
						episode: item.episode,
						airingAt: item.airingAt,
						fetchedAt,
					});
					rows.set(item.mediaId, group);
				}
				this.logger.debug(
					{
						event: "anime.schedule_loaded",
						provider,
						works: ids.length,
						broadcasts: items.length,
					},
					"Loaded broadcast schedule.",
				);
			}
			snapshot.rows = rows;
			snapshot.fetchedAt = fetchedAt;
			snapshot.failed = false;
			snapshot.retryAt = Date.now() + 15 * 60_000;
		} catch {
			snapshot.failed = true;
			snapshot.retryAt = Date.now() + 60_000;
			this.logger.warn(
				{ event: "anime.schedule_failed", cached: Boolean(snapshot.rows) },
				"Could not refresh broadcast schedule.",
			);
		} finally {
			snapshot.refreshing = false;
		}
	}
}
