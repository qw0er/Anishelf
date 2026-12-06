import { randomUUID } from "node:crypto";
import type { SourceContext } from "../application/context.js";
import {
	type FeedRecord,
	sourcePolicy as policy,
	SourceError,
} from "../domain/model.js";
import type { RssSourceOptions } from "./ports.js";

export class FeedReader {
	constructor(
		private readonly context: SourceContext,
		private readonly options: RssSourceOptions,
	) {}
	async fetch(feed: FeedRecord): Promise<FeedRecord> {
		this.context.open();
		const unconditional = { etag: null, lastModified: null };
		const validators = feed.checkedAt === null ? unconditional : feed;
		const fetch = () =>
			this.options.transport.fetch(feed.url, validators, this.context.signal);
		const response = await (this.options.gate &&
		this.options.transport.requestGate !== this.options.gate
			? this.options.gate.run(null, this.context.signal, fetch)
			: fetch());
		if (response.xml === null && feed.checkedAt === null)
			throw new SourceError("invalid_response");
		const entries =
			response.xml === null ? feed.entries : this.options.parse(response.xml);
		const retained = new Map(feed.entries.map((entry) => [entry.id, entry]));
		for (const entry of entries)
			retained.set(
				entry.id,
				response.xml === null
					? entry
					: {
							...entry,
							seedersObservedAt:
								entry.seeders == null ? null : this.context.now(),
						},
			);
		if (retained.size > policy.maximumRetainedItems)
			throw new SourceError("storage_limit");
		return {
			...feed,
			revision: randomUUID(),
			entries: [...retained.values()],
			etag: response.etag,
			lastModified: response.lastModified,
			checkedAt: this.context.now(),
			nextAttemptAt: this.context.now() + this.context.refreshIntervalMs(),
			failures: 0,
			error: null,
		};
	}
}
