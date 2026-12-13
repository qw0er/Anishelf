import { randomUUID } from "node:crypto";
import { DomainError } from "../../../../../shared/errors.js";
import type {
	TrackingConnection,
	TrackingProviderDescriptor,
	TrackingStatus,
} from "../domain/model.js";

export interface StandaloneBackend {
	provider: TrackingProviderDescriptor;
	scopeId: string;
}

/** The active scope can change without replacing the saved credential. */
export function backendStatus(
	connection: TrackingConnection,
	cloud: TrackingProviderDescriptor,
	connectivity: TrackingStatus["connectivity"],
	options: {
		providers?: readonly TrackingProviderDescriptor[];
		standalone?: StandaloneBackend;
	},
): TrackingStatus {
	const providers = options.standalone
		? [...(options.providers ?? [cloud]), options.standalone.provider]
		: options.providers;
	const common = {
		generation: connection.backendGeneration ?? connection.generation,
		...(providers ? { providers: [...providers] } : {}),
	};
	if (connection.standaloneSelected) {
		if (!options.standalone)
			throw new DomainError(
				"TRACKING_UNAVAILABLE",
				"Selected tracking backend is unavailable.",
			);
		return {
			...common,
			...options.standalone,
			account: null,
			state: "connected",
			connectivity: "available",
			checkedAt: null,
			...(connection.account && connection.credentialId
				? { savedCloudProviderKey: cloud.key }
				: {}),
		};
	}
	return {
		...common,
		provider: cloud,
		account: connection.account ? { ...connection.account } : null,
		state: connection.state,
		connectivity,
		checkedAt: connection.checkedAt,
	};
}

export function selectBackend(
	connection: TrackingConnection,
	current: TrackingStatus,
	providerKey: string,
	standalone?: StandaloneBackend,
) {
	const standaloneSelected = standalone?.provider.key === providerKey;
	if (!standaloneSelected && current.savedCloudProviderKey !== providerKey)
		throw new DomainError(
			"INVALID_REQUEST",
			"Tracking backend is unavailable or requires authorization.",
		);
	return { ...connection, standaloneSelected, backendGeneration: randomUUID() };
}
