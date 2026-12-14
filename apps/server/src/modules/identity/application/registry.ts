import type { ExternalWorkReference } from "@anishelf/contracts/references";
import { workReference } from "@anishelf/contracts/references";
import type { Logger } from "pino";
import { MetadataError } from "../../../shared/metadata-error.js";
import type { WorkReference } from "../domain/model.js";
import type { ReferenceStore } from "../ports.js";
import type { IdentityReader } from "../public.js";
export class ReferenceRegistry implements IdentityReader {
	constructor(
		private readonly source: {
			resolveReference(value: string, provider?: string): ExternalWorkReference;
		},
		private readonly store: ReferenceStore,
		private readonly logger?: Logger,
	) {}
	private storage<T>(operation: () => T): T {
		try {
			return operation();
		} catch (cause) {
			if (cause instanceof MetadataError) throw cause;
			this.logger?.error(
				{ event: "identity.storage_failed", err: cause },
				"Identity storage is unavailable.",
			);
			throw new MetadataError(
				{
					code: "storage-unavailable",
					message: "Metadata identity storage is unavailable.",
					retryAt: null,
				},
				{ cause },
			);
		}
	}
	referenceForExternal(reference: ExternalWorkReference): WorkReference {
		const id = this.storage(() => this.store.identify(reference));
		this.logger?.trace(
			{ event: "identity.reference_resolved", workId: id },
			"Project metadata identity resolved.",
		);
		return { id };
	}
	/** Explicit external-system bridge, separate from the public content API. */
	externalReference(
		reference: WorkReference,
		provider?: string,
	): ExternalWorkReference | null {
		const refs = this.references(reference);
		return (
			(provider ? refs.find((ref) => ref.provider === provider) : refs[0]) ??
			null
		);
	}
	resolveExternalReference(
		value: string,
		provider?: string,
	): ExternalWorkReference {
		const trimmed = value.trim();
		let parsed: ReturnType<typeof workReference> | undefined;
		try {
			parsed = workReference(trimmed);
		} catch {
			/* A raw ID or URL can be resolved by the provider below. */
		}
		if (parsed) return this.source.resolveReference(parsed.id, parsed.provider);
		try {
			const existing = this.externalReference({ id: trimmed });
			if (existing) return existing;
		} catch (error) {
			if (
				!(error instanceof MetadataError) ||
				error.failure.code !== "not-found"
			)
				throw error;
		}
		return this.source.resolveReference(trimmed, provider);
	}
	resolveReference(value: string): WorkReference {
		let external: ExternalWorkReference | null = null;
		try {
			external = workReference(value);
		} catch {}
		if (external)
			return this.referenceForExternal(
				this.source.resolveReference(external.id, external.provider),
			);
		const existing = this.storage(() => this.store.identity(value));
		return existing
			? { id: existing }
			: this.referenceForExternal(this.source.resolveReference(value));
	}
	references(reference: WorkReference) {
		const refs = this.storage(() => this.store.references(reference.id));
		if (refs.length !== 1)
			throw new MetadataError({
				code: "not-found",
				message: "Metadata work was not found.",
				retryAt: null,
			});
		return refs;
	}
}
