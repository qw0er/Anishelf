import { randomUUID } from "node:crypto";
import type { ExternalWorkReference } from "@anishelf/contracts/references";
import { workKey } from "@anishelf/contracts/references";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Store } from "../../../platform/database/store.js";
import type { ProjectLookup, ReferenceStore } from "../public.js";
import { metadataReferences } from "./schema.js";
export class ReferenceRepository implements ReferenceStore, ProjectLookup {
	constructor(private readonly store: Store) {}
	projectIds(sourceRows: readonly { provider: string; providerId: string }[]) {
		const refByProviderKey = new Map<string, string>();
		for (let offset = 0; offset < sourceRows.length; offset += 200) {
			const batch = sourceRows.slice(offset, offset + 200);
			const providers = [...new Set(batch.map((row) => row.provider))];
			const providerIds = [...new Set(batch.map((row) => row.providerId))];
			for (const ref of this.store
				.select()
				.from(metadataReferences)
				.where(
					and(
						inArray(metadataReferences.provider, providers),
						inArray(metadataReferences.providerId, providerIds),
					),
				)
				.all())
				refByProviderKey.set(
					workKey({
						provider: ref.provider,
						id: ref.providerId,
						mediaType: "anime",
					}),
					ref.workId,
				);
		}

		return refByProviderKey;
	}
	projectId(reference: ExternalWorkReference) {
		return (
			this.store
				.select({ id: metadataReferences.workId })
				.from(metadataReferences)
				.where(
					and(
						eq(metadataReferences.provider, reference.provider),
						eq(metadataReferences.providerId, reference.id),
					),
				)
				.get()?.id ?? null
		);
	}
	identify(reference: ExternalWorkReference): string {
		return this.store.transaction(() => {
			const existing = this.projectId(reference);
			if (existing) return existing;
			const id = randomUUID();
			this.store
				.insert(metadataReferences)
				.values({
					id,
					workId: id,
					provider: reference.provider,
					providerId: reference.id,
				})
				.run();
			return id;
		});
	}
	identity(id: string): string | null {
		return (
			this.store
				.select()
				.from(metadataReferences)
				.where(eq(metadataReferences.id, id))
				.get()?.workId ?? null
		);
	}
	references(id: string): ExternalWorkReference[] {
		const workId = this.identity(id);
		if (!workId) return [];
		return this.store
			.select()
			.from(metadataReferences)
			.where(eq(metadataReferences.workId, workId))
			.orderBy(
				asc(metadataReferences.provider),
				asc(metadataReferences.providerId),
			)
			.all()
			.map((row) => ({
				provider: row.provider,
				id: row.providerId,
				mediaType: "anime",
			}));
	}
}
