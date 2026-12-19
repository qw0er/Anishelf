import {
	standaloneTrackingCapabilities,
	type TrackingCapabilities,
} from "@anishelf/contracts/tracking";
import { type ViewingStatus, viewingStatuses } from "./viewing.js";
export interface TrackingAccount {
	id: string;
	name: string;
}
export interface TrackingConnection {
	providerKey?: string;
	standaloneSelected?: boolean;
	backendGeneration?: string;
	/** Cloud connection generation, also used to authenticate its credential file. */
	generation: string;
	account: TrackingAccount | null;
	credentialId: string | null;
	state: "disconnected" | "connected" | "authorization-required";
	checkedAt: number | null;
}
export interface TrackingStatus {
	provider: TrackingProviderDescriptor;
	providers?: TrackingProviderDescriptor[];
	scopeId?: string;
	savedCloudProviderKey?: string;
	generation: string;
	account: TrackingAccount | null;
	state: TrackingConnection["state"];
	connectivity: "unknown" | "available" | "unavailable";
	checkedAt: number | null;
}
export interface TrackingPreview {
	candidateId: string;
	account: TrackingAccount;
	expiresAt: number;
	generation: string;
}

/** Server-only authorization candidate, never part of an HTTP response. */
export interface TrackingCandidate {
	providerKey: string;
	id: string;
	credential: string;
	account: TrackingAccount;
	expiresAt: number;
	generation: string;
}

export interface TrackingAuthorization {
	provider: TrackingProviderDescriptor;
}

export interface TrackingProviderDescriptor {
	key: string;
	name: string;
	authorization:
		| { kind: "oauth2"; url: string }
		| {
				kind: "credential";
				label: string;
				personalToken?: boolean;
				url: string | null;
		  }
		| { kind: "none" };
	capabilities: TrackingCapabilities & {
		progress: "cumulative-episodes" | "episode-collections";
		maximumProgress: number;
		statuses: ViewingStatus[];
	};
}

export const localTrackingProvider: TrackingProviderDescriptor = {
	key: "local",
	name: "Local",
	authorization: { kind: "none" },
	capabilities: {
		...standaloneTrackingCapabilities,
		progress: "cumulative-episodes",
		maximumProgress: Number.MAX_SAFE_INTEGER,
		statuses: [...viewingStatuses],
	},
};
export const localTrackingScope = "local:library";
