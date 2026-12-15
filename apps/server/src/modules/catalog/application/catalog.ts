import type { CatalogOptions } from "../ports.js";
import type { AnimeCatalogApi } from "../public.js";
import { AcquisitionAssociation } from "./acquisition.js";
import { AssociationApplication } from "./associations.js";
import { AutomaticAdmission } from "./automatic.js";
import { CatalogContext } from "./context.js";
import { CatalogQueries } from "./queries.js";
import { CatalogRefresh } from "./refresh.js";
import { ReviewApplication } from "./review.js";
import { WorkApplication } from "./work.js";

/** Public facade; use cases share one lifecycle and transactional Catalog store. */
export class AnimeCatalogApplication implements AnimeCatalogApi {
	readonly associateAcquisition: AnimeCatalogApi["associateAcquisition"];
	readonly reviewAcquisition: AnimeCatalogApi["reviewAcquisition"];
	readonly reusableAcquisitions: AnimeCatalogApi["reusableAcquisitions"];
	readonly reusableIdentification: AnimeCatalogApi["reusableIdentification"];
	readonly findLocalWork: AnimeCatalogApi["findLocalWork"];
	readonly availableEpisodes: AnimeCatalogApi["availableEpisodes"];
	private readonly context: CatalogContext;
	private readonly associations: AssociationApplication;
	private readonly refreshing: CatalogRefresh;
	readonly index: AnimeCatalogApi["index"];
	readonly cards: AnimeCatalogApi["cards"];
	readonly list: AnimeCatalogApi["list"];
	readonly artwork: AnimeCatalogApi["artwork"];
	readonly getLocalWorkDetail: AnimeCatalogApi["getLocalWorkDetail"];
	readonly publish: AnimeCatalogApi["publish"];
	readonly source: AnimeCatalogApi["source"];
	readonly review: AnimeCatalogApi["review"];
	readonly fileReviews: AnimeCatalogApi["fileReviews"];
	readonly reviews: AnimeCatalogApi["reviews"];
	readonly reviewGroup: AnimeCatalogApi["reviewGroup"];
	readonly reviewSummary: AnimeCatalogApi["reviewSummary"];
	readonly reject: AnimeCatalogApi["reject"];
	readonly remove: AnimeCatalogApi["remove"];
	readonly preview: AnimeCatalogApi["preview"];
	readonly confirm: AnimeCatalogApi["confirm"];
	readonly refresh: AnimeCatalogApi["refresh"];
	readonly purgeDeletedFiles: AnimeCatalogApi["purgeDeletedFiles"];
	constructor(options: CatalogOptions) {
		this.context = new CatalogContext(options);
		const queries = new CatalogQueries(this.context);
		this.findLocalWork = async (reference) => {
			const scope = await this.context.scope();
			const work = options.store.findWork(reference);
			return work &&
				options.store
					.episodes(work.id)
					.some((episode) =>
						options.store
							.versions(episode.id, scope.ids)
							.some(({ review }) => review.available),
					)
				? work.id
				: null;
		};
		this.availableEpisodes = queries.availableEpisodes.bind(queries);
		const review = new ReviewApplication(this.context);
		this.associations = new AssociationApplication(this.context);
		const acquisition = new AcquisitionAssociation(
			this.context,
			this.associations,
		);
		this.associateAcquisition = acquisition.associate.bind(acquisition);
		this.reviewAcquisition = acquisition.review.bind(acquisition);
		this.reusableAcquisitions = acquisition.reusable.bind(acquisition);
		this.reusableIdentification = (sources, fingerprint) => {
			this.context.open();
			return options.store.reusableIdentification(sources, fingerprint);
		};
		const work = new WorkApplication(this.context, queries);
		this.refreshing = new CatalogRefresh(this.context, work);
		this.list = queries.list.bind(queries);
		this.index = queries.index.bind(queries);
		this.cards = queries.cards.bind(queries);
		this.artwork = queries.artwork.bind(queries);
		this.getLocalWorkDetail = async (id) => {
			const detail = await queries.getLocalWorkDetail(id);
			const refreshing = this.refreshing.request(id);
			detail.metadata.refreshing ||= refreshing;
			detail.metadata.refreshError =
				this.refreshing.failure(id) ?? detail.metadata.refreshError;
			return detail;
		};
		const automatic = new AutomaticAdmission(this.context, this.associations);
		this.publish = async (results, root, signal, fileIds, fingerprints) => {
			signal?.throwIfAborted();
			review.publish(results, root, fileIds, fingerprints);
			await automatic.admit(results, root, signal);
		};
		this.source = review.source.bind(review);
		this.review = review.get.bind(review);
		this.fileReviews = review.fileReviews.bind(review);
		this.reviews = review.reviews.bind(review);
		this.reviewGroup = review.group.bind(review);
		this.reviewSummary = review.summary.bind(review);
		this.reject = review.reject.bind(review);
		this.remove = review.remove.bind(review);
		this.preview = this.associations.preview.bind(this.associations);
		this.confirm = this.associations.confirm.bind(this.associations);
		this.refresh = work.refresh.bind(work);
		this.purgeDeletedFiles = (scopeId, fileIds) => {
			if (fileIds.length === 0) return;
			this.context.open();
			const result = options.store.purgeDeletedSources(scopeId, fileIds);
			for (const { workId, snapshotId } of result.releasedSnapshots)
				options.metadata.release(snapshotId, workId);
			if (
				result.associationsRemoved > 0 ||
				result.reviewsRemoved > 0 ||
				result.worksRemoved > 0
			) {
				options.logger.info(
					{
						event: "catalog.deleted_sources_purged",
						scopeId,
						files: fileIds.length,
						associationsRemoved: result.associationsRemoved,
						reviewsRemoved: result.reviewsRemoved,
						worksRemoved: result.worksRemoved,
					},
					"Purged catalog associations and reviews for deleted files.",
				);
			}
		};
	}
	close(): void {
		this.refreshing.close();
		this.context.close();
		this.associations.close();
	}
	quiesce(): Promise<void> {
		return this.refreshing.quiesce();
	}
}
