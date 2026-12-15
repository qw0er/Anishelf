import { workKey, workReference } from "@anishelf/contracts/references";
import type { Logger } from "pino";

import type {
	AnimeCatalogApi,
	CatalogMetadata as MetadataApi,
} from "../../modules/catalog/public.js";
import { isLocalCatalogUnavailable } from "../../modules/catalog/public.js";
import type { IdentityReader } from "../../modules/identity/public.js";
import type { WorkReference } from "../../modules/metadata/public.js";
import { MetadataError, workTitle } from "../../modules/metadata/public.js";
import { DomainError } from "../../shared/errors.js";

/** Descriptive reads are independent of viewing and download status. */
export interface AnimeDetail {
	reference: import("@anishelf/contracts/references").ExternalWorkReference;
	displayTitle: string;
	metadata:
		| import("../../modules/metadata/public.js").CachedMetadata<
				import("../../modules/metadata/public.js").WorkDetails
		  >
		| null;
	metadataError:
		| import("../../modules/metadata/public.js").MetadataFailure
		| null;
	local: import("../../modules/catalog/public.js").LocalWorkDetail | null;
}

export interface WorkDetailQuery {
	detail(
		input: { localWorkId: string } | { key: string } | { metadataId: string },
	): Promise<AnimeDetail>;
}
export class AnimeQueries implements WorkDetailQuery {
	constructor(
		private readonly catalog:
			| Pick<AnimeCatalogApi, "getLocalWorkDetail" | "findLocalWork">
			| undefined,
		private readonly metadata: Pick<MetadataApi, "get"> | undefined,
		private readonly logger: Logger,
		private readonly identities?: IdentityReader,
		private readonly titleDisplayPreference: () => import("../../modules/metadata/public.js").TitleDisplayPreference = () =>
			"native",
	) {}
	async detail(
		input: Parameters<WorkDetailQuery["detail"]>[0],
	): Promise<AnimeDetail> {
		const project = "metadataId" in input ? { id: input.metadataId } : null;
		const external = project
			? this.identities?.externalReference(project)
			: "key" in input
				? this.reference(input.key)
				: null;
		const localId =
			"localWorkId" in input
				? input.localWorkId
				: this.catalog && external
					? await this.findLocal(project ?? this.projectReference(external))
					: null;
		const local =
			localId && this.catalog
				? await this.catalog.getLocalWorkDetail(localId)
				: null;
		if ("localWorkId" in input && !local)
			throw new DomainError(
				"CATALOG_UNAVAILABLE",
				"Local Catalog is unavailable.",
			);
		const reference = local
			? this.identities?.externalReference(local.work.reference)
			: external;
		if (!reference)
			throw new DomainError(
				"INVALID_REQUEST",
				"Work association was not found.",
			);
		const key = workKey(reference);
		let metadata = local?.metadata ?? null;
		let metadataError: AnimeDetail["metadataError"] =
			!local && !this.metadata
				? {
						code: "unavailable",
						message: "Work information is unavailable.",
						retryAt: null,
					}
				: null;
		if (!local && this.metadata) {
			try {
				metadata = await this.metadata.get(
					project ?? this.projectReference(reference),
				);
			} catch (error) {
				if (!(error instanceof MetadataError)) throw error;
				metadataError = error.failure;
			}
		}
		const displayTitle = workTitle(
			metadata?.data.titles ?? [],
			local?.work.displayTitle ?? key,
			this.titleDisplayPreference(),
		);
		this.logger.trace(
			{
				event: "anime.detail_read",
				key,
				local: Boolean(local),
				metadata: Boolean(metadata),
			},
			"Anime detail projection read.",
		);
		return {
			reference,
			displayTitle,
			metadata,
			metadataError,
			local,
		};
	}
	private projectReference(
		reference: import("@anishelf/contracts/references").ExternalWorkReference,
	) {
		if (!this.identities)
			throw new MetadataError({
				code: "unavailable",
				message: "Work identity resolution is unavailable.",
				retryAt: null,
			});
		return this.identities.referenceForExternal(reference);
	}
	private reference(key: string) {
		try {
			return workReference(key);
		} catch {
			throw new DomainError("INVALID_REQUEST", "Invalid anime work identity.");
		}
	}

	private async findLocal(reference: WorkReference): Promise<string | null> {
		try {
			return (await this.catalog?.findLocalWork(reference)) ?? null;
		} catch (error) {
			if (isLocalCatalogUnavailable(error)) return null;
			throw error;
		}
	}
}
