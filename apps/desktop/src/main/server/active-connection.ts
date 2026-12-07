import type { ServerSignInResult } from "../../ipc/desktop.js";
import { parseServerOrigin } from "./address.js";
import { isDeviceToken } from "./device-token.js";

type DeviceTokenStore = {
	authorization(): string | undefined;
	set(token: string | null): Promise<void>;
};

type ConnectedServer =
	| { kind: "external"; origin: string; tokens: DeviceTokenStore }
	| { kind: "local"; origin: string; deviceToken: string };

function connectLocalBackend(backend: { origin: string; deviceToken: string }) {
	const address = URL.parse(backend.origin);
	if (
		address?.protocol !== "http:" ||
		address.hostname !== "127.0.0.1" ||
		!address.port ||
		address.origin !== backend.origin ||
		!isDeviceToken(backend.deviceToken)
	)
		throw new Error("Invalid local backend connection.");
	return {
		kind: "local",
		origin: backend.origin,
		deviceToken: backend.deviceToken,
	} as const;
}

function logLocalShutdownFailure(error: unknown) {
	console.warn("desktop.backend_shutdown_failed", { error });
}

interface ConnectionOptions {
	openTokens(origin: string): Promise<DeviceTokenStore>;
	attachCredentials(
		origin: string,
		authorization: () => string | undefined,
	): () => void;
	checkConnection(
		origin: string,
	): Promise<"ok" | "invalidResponse" | "slowResponse" | "unreachable">;
	signIn(
		origin: string,
		password: unknown,
	): Promise<{ token: string } | { status: number }>;
	writeOrigin(origin: string | null): Promise<void>;
	startLocalBackend(): Promise<{ origin: string; deviceToken: string }>;
	stopLocalBackend(): Promise<void>;
	onChanged(change: "connection" | "credentials"): void;
}

export class ActiveServerConnection {
	private readonly tokenStores = new Map<string, DeviceTokenStore>();
	private server!: ConnectedServer;
	private detachCredentials?: () => void;
	private switching = false;
	private disposed = false;

	constructor(private readonly options: ConnectionOptions) {}

	async initialize(
		connection: string | { origin: string; deviceToken: string },
	) {
		const server =
			typeof connection === "string"
				? await this.openExternalServer(connection)
				: connectLocalBackend(connection);
		if (!this.disposed) this.activateServer(server);
	}

	info() {
		return { kind: this.server.kind, origin: this.server.origin };
	}

	currentAuth() {
		const server = this.server;
		return {
			key: server.kind === "local" ? "local" : server.origin,
			origin: server.origin,
			authorization: () => {
				if (this.disposed || server !== this.server) return undefined;
				return server.kind === "local"
					? `Bearer ${server.deviceToken}`
					: server.tokens.authorization();
			},
		};
	}

	async clearDeviceToken(origin: unknown) {
		const server = this.server;
		if (this.disposed || server.kind !== "external" || origin !== server.origin)
			return;
		await server.tokens.set(null);
		if (!this.disposed && server === this.server)
			this.options.onChanged("credentials");
	}

	dispose() {
		if (this.disposed) return;
		this.disposed = true;
		this.detachCredentials?.();
		this.tokenStores.clear();
	}

	async signIn(
		target: unknown,
		password: unknown,
	): Promise<ServerSignInResult> {
		if (this.switching || this.disposed) return { status: "busy" };
		const origin = parseServerOrigin(target);
		if (!origin) return { status: "invalidAddress" };
		if (this.server.kind === "local" && origin === this.server.origin)
			return { status: "rejected", httpStatus: 403 };
		this.switching = true;
		try {
			const health = await this.options.checkConnection(origin);
			if (this.disposed) return { status: "busy" };
			if (health !== "ok") return { status: health };

			const login = await this.options.signIn(origin, password);
			if (this.disposed) return { status: "busy" };
			if ("status" in login) {
				if (login.status === 0) return { status: "unreachable" };
				return { status: "rejected", httpStatus: login.status };
			}

			const server =
				this.server.kind === "external" && origin === this.server.origin
					? this.server
					: await this.openExternalServer(origin);
			if (this.disposed) return { status: "busy" };
			await server.tokens.set(login.token);
			if (this.disposed) return { status: "busy" };
			await this.options.writeOrigin(origin);
			if (this.disposed) return { status: "busy" };
			const leavingLocal = this.server.kind === "local";
			if (server !== this.server) this.activateServer(server);
			else this.options.onChanged("credentials");
			if (leavingLocal)
				await this.options.stopLocalBackend().catch(logLocalShutdownFailure);
			console.info("desktop.device_signed_in", { origin });
			return { status: "ok", origin };
		} catch {
			console.error("desktop.server_sign_in_failed");
			return { status: "saveFailed" };
		} finally {
			this.switching = false;
		}
	}

	async useLocalBackend(): Promise<ServerSignInResult> {
		if (this.switching || this.disposed) return { status: "busy" };
		if (this.server.kind === "local")
			return { status: "ok", origin: this.server.origin };

		this.switching = true;
		try {
			let server: ReturnType<typeof connectLocalBackend>;
			try {
				server = connectLocalBackend(await this.options.startLocalBackend());
			} catch (error) {
				console.warn("desktop.local_backend_start_failed", { error });
				await this.options.stopLocalBackend().catch(logLocalShutdownFailure);
				return { status: "localStartFailed" };
			}
			try {
				if (this.disposed) return { status: "busy" };
				await this.options.writeOrigin(null);
			} catch (error) {
				console.warn("desktop.local_backend_save_failed", { error });
				await this.options.stopLocalBackend().catch(logLocalShutdownFailure);
				return { status: "saveFailed" };
			}
			if (this.disposed) return { status: "busy" };
			this.activateServer(server);
			return { status: "ok", origin: server.origin };
		} finally {
			this.switching = false;
		}
	}

	private async openExternalServer(origin: string) {
		let tokens = this.tokenStores.get(origin);
		if (!tokens) {
			tokens = await this.options.openTokens(origin);
			if (!this.disposed) this.tokenStores.set(origin, tokens);
		}
		return { kind: "external", origin, tokens } as const;
	}

	private activateServer(server: ConnectedServer) {
		this.detachCredentials?.();
		this.server = server;
		this.detachCredentials = this.options.attachCredentials(
			server.origin,
			this.currentAuth().authorization,
		);
		this.options.onChanged("connection");
		console.info("desktop.server_configured", { origin: server.origin });
	}
}
