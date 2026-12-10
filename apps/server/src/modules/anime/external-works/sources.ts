import type { MetadataProvider } from "./metadata/ports.js";
import type { TrackingProvider } from "./tracking/ports.js";

/** Self-contained external anime database source bundle. */
export interface ExternalWorkSource {
	readonly key: string;
	readonly metadata?: {
		readonly provider: MetadataProvider;
		readonly artworkHosts: readonly string[];
	};
	readonly tracking?: TrackingProvider;
	close(): Promise<void>;
}
