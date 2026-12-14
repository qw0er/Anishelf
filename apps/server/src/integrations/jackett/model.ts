export interface JackettBootstrapState {
	version: 1;
	instance: string | null;
	phase: "pending" | "attempted" | "complete" | "manual";
}

export interface JackettConfiguration {
	version: 1;
	generation: string;
	configured?: boolean;
	bootstrap?: JackettBootstrapState;
	connection: {
		url: string;
		apiKey: string | null;
		origin: "bundled" | "external";
		indexers: string[];
	} | null;
}
export interface JackettUpdate {
	generation: string;
	url: string;
	apiKey?: string | null;
	origin: "bundled" | "external";
	indexers: string[];
}
export interface JackettCapabilities {
	search: boolean;
	limit: number;
}
export type {
	DownloadContent as TorrentRead,
	SearchCoverage,
} from "../../modules/acquisition/sources/domain/evidence.js";
