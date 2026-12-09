import { and, eq, gt, lte, ne, or } from "drizzle-orm";
import { LRUCache } from "lru-cache";
import type { Store } from "../../../../platform/database/store.js";
import type { AuthenticationStore } from "../ports.js";
import { deviceSessions } from "./schema.js";

const deviceLookupPolicy = { max: 1024, ttl: 60_000 };
const maxMemorySessions = 2048;
const maxMemoryLinks = 1024;

interface MemorySession {
	data: string;
	generation: string | null;
	expiresAt: number;
}

interface MemoryLink {
	fileId: string;
	sourceVersion: string;
	fingerprint: string;
	expiresAt: number;
}

function sessionGeneration(data: string): string | null {
	try {
		const parsed = JSON.parse(data) as {
			__fastifySessionMetadata?: { generation?: unknown };
		};
		const generation = parsed.__fastifySessionMetadata?.generation;
		return typeof generation === "string" ? generation : null;
	} catch {
		return null;
	}
}

export class AuthenticationRepository implements AuthenticationStore {
	private readonly sessions = new LRUCache<string, MemorySession>({
		max: maxMemorySessions,
	});
	private readonly devices = new LRUCache<
		string,
		typeof deviceSessions.$inferSelect
	>(deviceLookupPolicy);
	private readonly links = new LRUCache<string, MemoryLink>({
		max: maxMemoryLinks,
	});

	constructor(private readonly store: Store) {}

	saveSession(id: string, data: string, expiresAt: number) {
		this.sessions.set(id, {
			data,
			generation: sessionGeneration(data),
			expiresAt,
		});
	}

	compareAndSetSession(
		id: string,
		expectedGeneration: string,
		data: string,
		expiresAt: number,
	) {
		const existing = this.sessions.get(id);
		const now = Date.now();
		if (!existing || existing.expiresAt <= now) {
			if (existing) this.sessions.delete(id);
			return false;
		}
		// LEGACY_COMPAT(auth-session-generation): Fastify uses the store ID as the generation when session metadata lacks a generation.
		if ((existing.generation ?? id) !== expectedGeneration) return false;
		this.sessions.set(id, {
			data,
			generation: sessionGeneration(data),
			expiresAt,
		});
		return true;
	}

	readSession(id: string, now: number) {
		const cached = this.sessions.get(id);
		if (!cached) return undefined;
		if (cached.expiresAt <= now) {
			this.sessions.delete(id);
			return undefined;
		}
		return cached.data;
	}

	deleteSession(id: string) {
		this.sessions.delete(id);
	}

	clear() {
		this.store.delete(deviceSessions).run();
		this.sessions.clear();
		this.devices.clear();
		this.links.clear();
	}

	saveDeviceSession(
		session: Parameters<AuthenticationStore["saveDeviceSession"]>[0],
	) {
		this.store.transaction((tx) => {
			tx.delete(deviceSessions)
				.where(
					or(
						lte(deviceSessions.expiresAt, session.createdAt),
						ne(deviceSessions.fingerprint, session.fingerprint),
					),
				)
				.run();
			tx.insert(deviceSessions).values(session).run();
		});
		this.devices.clear();
	}

	readDeviceSession(tokenHash: string, fingerprint: string, now: number) {
		let device = this.devices.get(tokenHash);
		if (
			!device ||
			device.fingerprint !== fingerprint ||
			device.expiresAt <= now
		) {
			device = this.store
				.select()
				.from(deviceSessions)
				.where(
					and(
						eq(deviceSessions.tokenHash, tokenHash),
						eq(deviceSessions.fingerprint, fingerprint),
						gt(deviceSessions.expiresAt, now),
					),
				)
				.get();
			if (!device) return undefined;
			this.devices.set(tokenHash, device);
		}
		const { id, name, createdAt, expiresAt } = device;
		return { id, name, createdAt, expiresAt };
	}

	deleteDeviceSession(id: string) {
		this.devices.clear();
		return (
			this.store.delete(deviceSessions).where(eq(deviceSessions.id, id)).run()
				.changes > 0
		);
	}

	saveLink(link: Parameters<AuthenticationStore["saveLink"]>[0]) {
		this.links.set(link.tokenHash, {
			fileId: link.fileId,
			sourceVersion: link.sourceVersion,
			fingerprint: link.fingerprint,
			expiresAt: link.expiresAt,
		});
	}

	readLink(tokenHash: string, now: number) {
		const cached = this.links.get(tokenHash);
		if (!cached) return undefined;
		if (cached.expiresAt <= now) {
			this.links.delete(tokenHash);
			return undefined;
		}
		return {
			fileId: cached.fileId,
			sourceVersion: cached.sourceVersion,
			fingerprint: cached.fingerprint,
		};
	}
}
