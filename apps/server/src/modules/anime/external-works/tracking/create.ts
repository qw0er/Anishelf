import type { Logger } from "pino";
import { externalIdParts } from "../../../../shared/external-reference.js";
import { TrackingAccountApplication } from "./application/account.js";
import { TrackingAuthorizations } from "./application/authorizations.js";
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
import type { TrackingProviderDescriptor } from "./domain/model.js";
import { TrackingCredentialFiles } from "./infrastructure/credentials.js";
import type {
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
	providers: readonly TrackingProvider[];
	logger?: Logger;
}
export async function createTrackingModule(
	options: TrackingModuleOptions,
): Promise<TrackingModule> {
	const logger = options.logger?.child({ module: "tracking" });
	const providers = indexTrackingProviders(options.providers);
	const defaultProvider = options.providers[0];
	if (!defaultProvider)
		throw new Error("At least one tracking provider is required.");
	const credentials = new TrackingCredentialFiles(options.dataDir);
	const accounts = createTrackingAccounts({
		providers: options.providers,
		store: options.store,
		credentials,
		...(logger ? { logger } : {}),
	});
	await credentials.initialize(options.store.get()?.credentialId ?? null);
	await accounts.initialize();
	const sourceFor = (accountId: string) =>
		providers.get(externalIdParts(accountId).provider) ?? defaultProvider;
	const lists = new TrackingListReader({
		access: accounts,
		store: options.listStore,
		provider: {
			read: (...args) =>
				sourceFor(args[0].accountId).listProvider.read(...args),
		},
		...(logger ? { logger } : {}),
	});
	const updates = new TrackingUpdates({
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
			providers: [...providers.keys()],
		},
		"Tracking account, list and update services configured.",
	);
	return new TrackingModule(accounts, lists, updates);
}

export function createTrackingBindings(
	options: TrackingBindingServiceOptions,
): TrackingBindingService {
	return new TrackingBindingService(options);
}
