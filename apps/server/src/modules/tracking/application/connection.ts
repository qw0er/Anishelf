import { randomUUID } from "node:crypto";
import type { Logger } from "pino";
import { DomainError } from "../../../shared/errors.js";
import { externalIdParts } from "../../../shared/external-reference.js";
import type { TrackingLease } from "../domain/list.js";
import type {
	TrackingAccount,
	TrackingAuthorization,
	TrackingCandidate,
	TrackingConnection,
	TrackingStatus,
} from "../domain/model.js";
import type {
	TrackingAccountProvider,
	TrackingCredentials,
	TrackingStore,
} from "../ports.js";
import {
	backendStatus,
	type StandaloneBackend,
	selectBackend,
} from "./backend-selection.js";

export interface TrackingConnectionOptions {
	providerFor?(key: string): TrackingAccountProvider | undefined;
	authorization: TrackingAuthorization;
	providers?: readonly TrackingAuthorization["provider"][];
	standalone?: StandaloneBackend;
	store: TrackingStore;
	credentials: TrackingCredentials;
	now?: () => number;
	logger?: Logger;
	onChange(): void;
}
export class TrackingConnectionState {
	private readonly logger: Logger | undefined;
	private connection: TrackingConnection;
	private reading?: { generation: string; value: Promise<string> };
	private connectivity: TrackingStatus["connectivity"] = "unknown";
	private readonly lifetime = new AbortController();
	private accountLifetime = new AbortController();
	constructor(private readonly options: TrackingConnectionOptions) {
		this.logger = options.logger;
		this.connection = options.store.get() ?? {
			providerKey: options.authorization.provider.key,
			generation: randomUUID(),
			account: null,
			credentialId: null,
			state: "disconnected",
			checkedAt: null,
		};
		if (
			this.connection.account &&
			externalIdParts(this.connection.account.id).provider !==
				this.descriptor().key
		) {
			this.connection = {
				providerKey: this.descriptor().key,
				generation: randomUUID(),
				...(this.connection.standaloneSelected
					? {
							standaloneSelected: true,
							backendGeneration: this.activeGeneration(),
						}
					: {}),
				account: null,
				credentialId: null,
				state: "disconnected",
				checkedAt: null,
			};
			options.store.save(this.connection);
			this.logger?.info(
				{
					event: "tracking.provider_changed",
					provider: options.authorization.provider.key,
				},
				"Tracking provider changed; previous account disconnected.",
			);
		}
		if (!options.store.get()) options.store.save(this.connection);
	}
	async initialize(): Promise<void> {
		if (this.connection.credentialId && this.status().account) {
			try {
				await this.options.credentials.read(this.connection);
			} catch {
				this.connection = {
					...this.connection,
					state: "authorization-required",
				};
				this.options.store.save(this.connection);
				this.logger?.warn(
					{ event: "tracking.authorization_required", phase: "startup" },
					"Tracking credential is missing or invalid; reconnect required.",
				);
			}
		}
	}
	private descriptor() {
		return (
			this.options.providers?.find(
				(provider) => provider.key === this.connection.providerKey,
			) ?? this.options.authorization.provider
		);
	}
	status(): TrackingStatus {
		return backendStatus(
			this.connection,
			this.descriptor(),
			this.connectivity,
			this.options,
		);
	}
	private activeGeneration(connection = this.connection): string {
		return connection.backendGeneration ?? connection.generation;
	}
	private changeConnection(
		next: TrackingConnection,
		connectivity: TrackingStatus["connectivity"],
	): void {
		this.connection = next;
		this.connectivity = connectivity;
		this.accountLifetime.abort();
		this.accountLifetime = new AbortController();
		this.options.onChange();
	}
	selectBackend(providerKey: string, generation: string): TrackingStatus {
		this.assertGeneration(generation);
		const current = this.status();
		if (current.provider.key === providerKey) return current;
		const next = selectBackend(
			this.connection,
			current,
			providerKey,
			this.options.standalone,
		);
		try {
			this.options.store.save(next);
		} catch {
			this.logger?.error(
				{
					event: "tracking.persistence_failed",
					operation: "select-backend",
					provider: providerKey,
				},
				"Tracking backend selection could not be persisted.",
			);
			throw new DomainError(
				"TRACKING_UNAVAILABLE",
				"Tracking backend could not be saved.",
			);
		}
		this.changeConnection(next, "unknown");
		this.logger?.info(
			{
				event: "tracking.backend_selected",
				provider: providerKey,
				previous: current.provider.key,
				generation: next.backendGeneration,
			},
			"Tracking backend selected.",
		);
		return this.status();
	}
	private async removeCredential(
		id: string,
		phase: "rollback" | "replacement" | "disconnect",
	): Promise<void> {
		try {
			await this.options.credentials.remove(id);
		} catch {
			this.logger?.warn(
				{ event: "tracking.credential_cleanup_failed", phase },
				"Tracking credential cleanup failed.",
			);
			throw new DomainError(
				"TRACKING_UNAVAILABLE",
				"Credential cleanup failed.",
			);
		}
	}
	currentCredential(connection: TrackingConnection) {
		const generation = this.activeGeneration(connection);
		const provider = this.options.providerFor?.(this.descriptor().key);
		if (!provider?.refresh) return this.options.credentials.read(connection);
		if (this.reading?.generation === generation) return this.reading.value;
		const value = this.renew(
			connection,
			generation,
			provider.refresh.bind(provider),
		).finally(() => {
			if (this.reading?.value === value) delete this.reading;
		});
		this.reading = { generation, value };
		return value;
	}
	private async renew(
		connection: TrackingConnection,
		generation: string,
		refresh: NonNullable<TrackingAccountProvider["refresh"]>,
	) {
		const signal = this.accountSignal();
		const previous = connection.credentialId;
		const raw = await this.options.credentials.read(connection);
		this.assertCurrent(generation);
		const updated = await refresh(raw, signal);
		this.assertCurrent(generation);
		if (raw === updated) return raw;
		const credentialId = randomUUID();
		try {
			await this.options.credentials.write(
				{ ...connection, credentialId },
				updated,
			);
			this.assertCurrent(generation);
			const next = { ...this.connection, credentialId };
			this.options.store.save(next);
			this.connection = next;
		} catch (error) {
			await this.removeCredential(credentialId, "rollback").catch(
				() => undefined,
			);
			if (error instanceof DomainError) throw error;
			throw new DomainError(
				"TRACKING_UNAVAILABLE",
				"Could not save refreshed credentials.",
			);
		}
		if (previous)
			await this.removeCredential(previous, "replacement").catch(
				() => undefined,
			);
		this.logger?.info(
			{
				event: "tracking.credential_refreshed",
				provider: connection.providerKey,
			},
			"Tracking credential refreshed.",
		);
		return updated;
	}
	/** Internal account capability, supplied only to the list reader by composition. */
	async acquire(): Promise<TrackingLease> {
		this.assertOpen();
		const connection = { ...this.connection };
		if (
			!this.status().account ||
			!connection.account ||
			connection.state !== "connected"
		)
			throw new DomainError(
				"TRACKING_AUTHORIZATION_REQUIRED",
				"Connect Tracking first.",
			);
		const signal = AbortSignal.any([
			this.lifetime.signal,
			this.accountLifetime.signal,
		]);
		const credential = await this.currentCredential(connection);
		const generation = this.activeGeneration(connection);
		this.assertGeneration(generation);
		signal.throwIfAborted();
		return {
			accountId: connection.account.id,
			generation,
			credential,
			signal,
		};
	}
	assertCurrent(generation: string): void {
		this.assertGeneration(generation);
	}
	authorizationFailed(generation: string): void {
		this.assertGeneration(generation);
		const next: TrackingConnection = {
			...this.connection,
			state: "authorization-required",
		};
		this.options.store.save(next);
		this.connection = next;
		this.logger?.warn(
			{ event: "tracking.authorization_required", phase: "list", generation },
			"Tracking list authorization requires reconnection.",
		);
	}
	private now(): number {
		return (this.options.now ?? Date.now)();
	}
	assertOpen(): void {
		if (this.lifetime.signal.aborted)
			throw new DomainError("TRACKING_UNAVAILABLE", "Tracking is stopped.");
	}
	private assertGeneration(generation: string): void {
		this.assertOpen();
		if (this.activeGeneration() !== generation)
			throw new DomainError(
				"TRACKING_CONFLICT",
				"Tracking connection changed. Retry.",
			);
	}
	async connect(
		candidate: TrackingCandidate,
		generation: string,
	): Promise<TrackingStatus> {
		this.assertGeneration(generation);
		const next: TrackingConnection = {
			providerKey: candidate.providerKey,
			generation: randomUUID(),
			account: candidate.account,
			credentialId: randomUUID(),
			state: "connected",
			checkedAt: this.now(),
		};
		try {
			await this.options.credentials.write(next, candidate.credential);
			this.assertGeneration(generation);
			this.options.store.save(next);
		} catch (error) {
			if (
				!this.lifetime.signal.aborted &&
				!(error instanceof DomainError && error.code === "TRACKING_CONFLICT")
			)
				this.logger?.error(
					{ event: "tracking.persistence_failed", operation: "confirm" },
					"Tracking account connection could not be persisted.",
				);
			if (next.credentialId)
				await this.removeCredential(next.credentialId, "rollback").catch(
					() => {},
				);
			throw new DomainError(
				"TRACKING_UNAVAILABLE",
				"Account connection could not be saved.",
			);
		}
		const previous = this.connection;
		this.changeConnection(next, "available");
		if (previous.credentialId)
			await this.removeCredential(previous.credentialId, "replacement").catch(
				() => {},
			);
		this.logger?.info(
			{
				event: "tracking.account_connected",
				provider: candidate.providerKey,
				accountId: next.account?.id,
				generation: next.generation,
			},
			"Tracking account connected.",
		);
		return this.status();
	}
	async disconnect(generation: string): Promise<TrackingStatus> {
		this.assertGeneration(generation);
		if (this.status().provider.authorization.kind === "none")
			throw new DomainError(
				"INVALID_REQUEST",
				"Select a cloud tracking backend before disconnecting its account.",
			);
		const previous = this.connection;
		const next: TrackingConnection = {
			providerKey: this.descriptor().key,
			generation: randomUUID(),
			account: null,
			credentialId: null,
			state: "disconnected",
			checkedAt: null,
		};
		try {
			this.options.store.save(next);
		} catch {
			this.logger?.error(
				{ event: "tracking.persistence_failed", operation: "disconnect" },
				"Tracking disconnect could not be persisted.",
			);
			throw new DomainError(
				"TRACKING_UNAVAILABLE",
				"Disconnect could not be saved.",
			);
		}
		this.changeConnection(next, "unknown");
		if (previous.credentialId) {
			try {
				await this.removeCredential(previous.credentialId, "disconnect");
			} catch {
				throw new DomainError(
					"TRACKING_UNAVAILABLE",
					"Disconnected, but credential cleanup failed.",
				);
			}
		}
		this.logger?.info(
			{ event: "tracking.account_disconnected", generation: next.generation },
			"Tracking account disconnected locally.",
		);
		return this.status();
	}

	get signal(): AbortSignal {
		return this.lifetime.signal;
	}
	snapshot(): TrackingConnection {
		return {
			...this.connection,
			account: this.connection.account ? { ...this.connection.account } : null,
		};
	}
	accountSignal(): AbortSignal {
		return AbortSignal.any([this.lifetime.signal, this.accountLifetime.signal]);
	}
	checked(connection: TrackingConnection, account: TrackingAccount): void {
		this.assertGeneration(this.activeGeneration(connection));
		const next: TrackingConnection = {
			...this.connection,
			account,
			state: "connected",
			checkedAt: this.now(),
		};
		this.options.store.save(next);
		this.connection = next;
		this.connectivity = "available";
	}
	checkFailed(connection: TrackingConnection, unauthorized: boolean): void {
		this.assertGeneration(this.activeGeneration(connection));
		this.connectivity = "unavailable";
		if (unauthorized) {
			const next: TrackingConnection = {
				...this.connection,
				state: "authorization-required",
				checkedAt: this.now(),
			};
			this.options.store.save(next);
			this.connection = next;
		}
	}
	stop(): void {
		this.lifetime.abort();
		this.accountLifetime.abort();
	}
}
