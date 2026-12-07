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
		const hasSnapshot = feed.checkedAt !== null;
		let response = await this.request(
			feed.url,
			hasSnapshot ? feed : unconditional,
		);
		if (response.xml === null && !hasSnapshot) {
			this.options.logger.debug(
				{ event: "acquisition.rss_retry_without_snapshot", feedId: feed.id },
				"Feed returned no body without a local snapshot. Retrying without validators.",
			);
			response = await this.request(feed.url, unconditional);
		}
		if (response.xml === null && !hasSnapshot)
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
	private request(
		url: string,
		validators: Pick<FeedRecord, "etag" | "lastModified">,
	) {
		const { gate, transport } = this.options;
		const fetch = () => transport.fetch(url, validators, this.context.signal);
		return gate && transport.requestGate !== gate
			? gate.run(null, this.context.signal, fetch)
			: fetch();
	}
}
