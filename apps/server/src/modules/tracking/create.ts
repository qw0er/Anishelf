import type { Logger } from "pino";
import { externalIdParts } from "../../shared/external-reference.js";
import { TrackingAccountApplication } from "./application/account.js";
import { TrackingAuthorizations } from "./application/authorizations.js";
import {
	CloudTrackingBackend,
	LocalTrackingBackend,
	type TrackingBackend,
} from "./application/backend.js";
import type { StandaloneBackend } from "./application/backend-selection.js";
import {
	TrackingBindingService,
	type TrackingBindingServiceOptions,
} from "./application/bindings.js";
import { TrackingConnectionState } from "./application/connection.js";
import { TrackingConnectionCheck } from "./application/connection-check.js";
import { TrackingDiagnostics } from "./application/diagnostics.js";
import { TrackingListReader } from "./application/list-cache.js";
import { TrackingModule } from "./application/tracking.js";
import { TrackingUpdates } from "./application/updates.js";
import {
	localTrackingProvider,
	localTrackingScope,
	type TrackingProviderDescriptor,
} from "./domain/model.js";
import { TrackingCredentialFiles } from "./infrastructure/credentials.js";
import type {
	LocalTrackingStore,
	TrackingAccountProvider,
	TrackingCredentials,
	TrackingListStore,
	TrackingOperationStore,
	TrackingProvider,
	TrackingStore,
} from "./ports.js";

function indexTrackingProviders<
	T extends { descriptor: TrackingProviderDescriptor },
>(providers: readonly T[]): Map<string, T> {
	if (!providers.length)
		throw new Error("At least one tracking provider is required.");
	const byKey = new Map<string, T>();
	for (const provider of providers) {
		if (byKey.has(provider.descriptor.key))
			throw new Error(
				`Duplicate tracking provider key: ${provider.descriptor.key}.`,
			);
		byKey.set(provider.descriptor.key, provider);
	}
	return byKey;
}

export interface TrackingAccountAssemblyOptions {
	providers: readonly {
		descriptor: TrackingProviderDescriptor;
		accountProvider: TrackingAccountProvider;
	}[];
	store: TrackingStore;
	credentials: TrackingCredentials;
	standalone?: StandaloneBackend;
	now?: () => number;
	logger?: Logger;
}
export function createTrackingAccounts(
	options: TrackingAccountAssemblyOptions,
): TrackingAccountApplication {
	const logger = options.logger?.child({
		module: "tracking",
	});
	const providers = indexTrackingProviders(options.providers);
	const defaultProvider = options.providers[0];
	if (!defaultProvider)
		throw new Error("At least one tracking provider is required.");
	const providerFor = (key: string) => providers.get(key)?.accountProvider;
	let authorizations: TrackingAuthorizations;
	const connection = new TrackingConnectionState({
		authorization: { provider: defaultProvider.descriptor },
		...(options.providers.length > 1
			? {
					providers: options.providers.map(({ descriptor }) => descriptor),
				}
			: {}),
		store: options.store,
		...(options.standalone ? { standalone: options.standalone } : {}),
		credentials: options.credentials,
		...(options.now ? { now: options.now } : {}),
		...(logger ? { logger } : {}),
		onChange: () => authorizations.clear(),
	});
	authorizations = new TrackingAuthorizations(
		connection,
		providerFor,
		options.now ?? Date.now,
		logger,
	);
	const checks = new TrackingConnectionCheck(
		connection,
		options.credentials,
		providerFor,
		logger,
	);
	const diagnostics = new TrackingDiagnostics(connection, logger);
	return new TrackingAccountApplication({
		connection,
		authorizations,
		checks,
		diagnostics,
		...(logger ? { logger } : {}),
	});
}
export interface TrackingModuleOptions {
	dataDir: string;
	store: TrackingStore;
	listStore: TrackingListStore;
	operationStore: TrackingOperationStore;
	localStore?: LocalTrackingStore;
	descriptions?: import("./ports.js").TrackingDescriptions;
	providers: readonly TrackingProvider[];
	logger?: Logger;
}
export async function createTrackingModule(
	options: TrackingModuleOptions,
): Promise<TrackingModule> {
	const logger = options.logger?.child({ module: "tracking" });
	const providers = indexTrackingProviders(options.providers);
	const credentials = new TrackingCredentialFiles(options.dataDir);
	const accounts = createTrackingAccounts({
		providers: options.providers,
		store: options.store,
		...(options.localStore
			? {
					standalone: {
						provider: localTrackingProvider,
						scopeId: localTrackingScope,
					},
				}
			: {}),
		credentials,
		...(logger ? { logger } : {}),
	});
	await using startup = new AsyncDisposableStack();
	startup.defer(() => accounts.close());
	await credentials.initialize(options.store.get()?.credentialId ?? null);
	await accounts.initialize();
	const sourceFor = (accountId: string) => {
		const source = providers.get(externalIdParts(accountId).provider);
		if (!source) throw new Error("No tracking provider for account.");
		return source;
	};
	const lists = new TrackingListReader({
		access: accounts,
		store: options.listStore,
		...(options.descriptions ? { descriptions: options.descriptions } : {}),
		provider: {
			read: (...args) =>
				sourceFor(args[0].accountId).listProvider.read(...args),
		},
		...(logger ? { logger } : {}),
	});
	startup.defer(() => lists.close());
	const cloud = new CloudTrackingBackend(lists, options.operationStore);
	const backends = new Map<string, TrackingBackend>();
	for (const key of providers.keys()) backends.set(key, cloud);
	if (options.localStore) {
		if (backends.has(localTrackingProvider.key))
			throw new Error("Duplicate tracking backend.");
		backends.set(
			localTrackingProvider.key,
			new LocalTrackingBackend(
				accounts,
				options.localStore,
				options.operationStore,
				logger,
				options.descriptions,
			),
		);
	}
	const backend = () => {
		const active = backends.get(accounts.status().provider.key);
		if (!active) throw new Error("Tracking backend is unavailable.");
		return active;
	};
	const updates = new TrackingUpdates({
		backend,
		access: accounts,
		store: options.operationStore,
		provider: {
			get: (...args) =>
				sourceFor(args[0].accountId).updateProvider.get(...args),
			inspectProgress: async (...args) =>
				sourceFor(args[0].accountId).updateProvider.inspectProgress?.(...args),
			save: (...args) =>
				sourceFor(args[0].accountId).updateProvider.save(...args),
		},
		confirmed: (accountId, mediaId, remote) =>
			lists.confirmed(accountId, mediaId, remote),
		...(logger ? { logger } : {}),
	});
	logger?.debug(
		{
			event: "tracking.services_configured",
			providers: [...backends.keys()],
		},
		"Tracking account, list and update services configured.",
	);
	const module = new TrackingModule(
		accounts,
		lists,
		updates,
		backend,
		options.descriptions,
	);
	startup.move();
	return module;
}

export function createTrackingBindings(
	options: TrackingBindingServiceOptions,
): TrackingBindingService {
	return new TrackingBindingService(options);
}
