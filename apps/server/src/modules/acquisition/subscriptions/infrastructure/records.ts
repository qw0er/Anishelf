import type { Store } from "../../../../platform/database/store.js";
import type {
	Subscription,
	SubscriptionAuthorization,
} from "../domain/model.js";
import * as s from "./schema.js";

export function readAcquisitionSubscriptions(
	_store: Store,
	row: typeof s.acquisitionSubscriptions.$inferSelect,
	discovery?: Subscription["discovery"],
): Subscription {
	return {
		...(row.lastErrorPresent
			? { lastError: row.lastErrorPresent ? row.lastError : undefined }
			: {}),
		...(row.schedule ? { schedule: row.schedule } : {}),
		...(discovery ? { discovery } : {}),
		...(row.automatic ? { automatic: row.automatic } : {}),
		...(row.createdBy === "watching" ? { createdBy: "watching" as const } : {}),
		...(row.watchingAccountId
			? { watchingAccountId: row.watchingAccountId }
			: {}),
		...(row.completion ? { completion: row.completion } : {}),
		workKey: row.workKey,
		feedId: row.feedId,
		...(row.sourceInput ? { sourceInput: row.sourceInput } : {}),
		startEpisode: row.startEpisode,
		profileId: row.profileId,
		enabled: row.enabled,
		revision: row.revision,
	} as Subscription;
}

export function writeAcquisitionSubscriptions(
	connection: Store,
	value: Subscription,
): void {
	connection.transaction((store) => {
		const row0 = {
			schedule: value.schedule ?? null,
			automatic: value.automatic ?? null,
			createdBy: value.createdBy ?? null,
			watchingAccountId: value.watchingAccountId ?? null,
			completion: value.completion ?? null,
			lastError: value?.lastError ?? null,
			lastErrorPresent: value?.lastError !== undefined,
			workKey: value?.workKey,
			feedId: value?.feedId,
			sourceInput: value.sourceInput ?? null,
			startEpisode: value?.startEpisode,
			profileId: value.profileId ?? null,
			enabled: value?.enabled,
			revision: value?.revision,
		};
		store
			.insert(s.acquisitionSubscriptions)
			.values(row0)
			.onConflictDoUpdate({
				target: s.acquisitionSubscriptions.workKey,
				set: row0,
			})
			.run();
	});
}

export function readAcquisitionAuthorizations(
	_store: Store,
	row: typeof s.acquisitionAuthorizations.$inferSelect,
): SubscriptionAuthorization {
	return {
		workKey: row.workKey,
		feedId: row.feedId,
		startEpisode: row.startEpisode,
		destinationRevision: row.destinationRevision,
		connectionGeneration: row.connectionGeneration,
	} as SubscriptionAuthorization;
}

export function writeAcquisitionAuthorizations(
	connection: Store,
	value: SubscriptionAuthorization,
): void {
	connection.transaction((store) => {
		const row0 = {
			workKey: value?.workKey,
			feedId: value?.feedId,
			startEpisode: value?.startEpisode,
			destinationRevision: value?.destinationRevision,
			connectionGeneration: value?.connectionGeneration,
		};
		store
			.insert(s.acquisitionAuthorizations)
			.values(row0)
			.onConflictDoUpdate({
				target: s.acquisitionAuthorizations.workKey,
				set: row0,
			})
			.run();
	});
}
