import { and, eq, gt, lte, ne, or, sql } from "drizzle-orm";
import { LRUCache } from "lru-cache";
import type { Store } from "../../../../platform/database/store.js";
import type { AuthenticationStore } from "../ports.js";
import {
	authSessionRow,
	readAuthSessions,
	writeAuthSessions,
} from "./records.js";
import { authSessions, deviceSessions, mediaAccessLinks } from "./schema.js";
import type { SessionRecord } from "./session-record.js";

const lookupPolicy = { max: 1024, ttl: 60_000 };

export class AuthenticationRepository implements AuthenticationStore {
	private readonly sessions = new LRUCache<
		string,
		{ data: string; expiresAt: number }
	>(lookupPolicy);
	private readonly devices = new LRUCache<
		string,
		typeof deviceSessions.$inferSelect
	>(lookupPolicy);
	private readonly links = new LRUCache<
		string,
		typeof mediaAccessLinks.$inferSelect
	>(lookupPolicy);

	constructor(private readonly store: Store) {}

	saveSession(id: string, data: string, expiresAt: number) {
		this.store
			.delete(authSessions)
			.where(lte(authSessions.expiresAt, Date.now()))
			.run();
		const value = JSON.parse(data) as Omit<SessionRecord, "id" | "expiresAt">;
		writeAuthSessions(this.store, { ...value, id, expiresAt });
		this.sessions.delete(id);
	}

	compareAndSetSession(
		id: string,
		expectedGeneration: string,
		data: string,
		expiresAt: number,
	) {
		const value = JSON.parse(data) as Omit<SessionRecord, "id" | "expiresAt">;
		const { id: _id, ...row } = authSessionRow({ ...value, id, expiresAt });
		// Fastify uses the store ID as the generation for legacy sessions.
		const generation = sql`coalesce(${authSessions.generation}, ${authSessions.id})`;
		const result = this.store
			.update(authSessions)
			.set(row)
			.where(
				and(
					eq(authSessions.id, id),
					eq(generation, expectedGeneration),
					gt(authSessions.expiresAt, Date.now()),
				),
			)
			.run();
		this.sessions.delete(id);
		return result.changes > 0;
	}

	readSession(id: string, now: number) {
		const cached = this.sessions.get(id);
		if (cached && cached.expiresAt > now) return cached.data;
		const row = this.store
			.select()
			.from(authSessions)
			.where(and(eq(authSessions.id, id), gt(authSessions.expiresAt, now)))
			.get();
		if (!row) return undefined;
		const {
			id: _id,
			expiresAt: _expiresAt,
			...value
		} = readAuthSessions(this.store, row);
		const data = JSON.stringify(value);
		this.sessions.set(id, { data, expiresAt: row.expiresAt });
		return data;
	}

	deleteSession(id: string) {
		this.store.delete(authSessions).where(eq(authSessions.id, id)).run();
		this.sessions.delete(id);
	}
	clear() {
		this.store.transaction((tx) => {
			tx.delete(authSessions).run();
			tx.delete(deviceSessions).run();
			tx.delete(mediaAccessLinks).run();
		});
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
		this.store
			.delete(mediaAccessLinks)
			.where(lte(mediaAccessLinks.expiresAt, Date.now()))
			.run();
		this.store.insert(mediaAccessLinks).values(link).run();
	}
	readLink(tokenHash: string, now: number) {
		const cached = this.links.get(tokenHash);
		if (cached && cached.expiresAt > now) return { ...cached };
		const link = this.store
			.select()
			.from(mediaAccessLinks)
			.where(
				and(
					eq(mediaAccessLinks.tokenHash, tokenHash),
					gt(mediaAccessLinks.expiresAt, now),
				),
			)
			.get();
		if (link) this.links.set(tokenHash, link);
		return link;
	}
}
