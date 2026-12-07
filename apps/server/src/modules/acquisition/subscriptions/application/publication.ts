import { SourceError, type SourcePublication } from "../../sources/public.js";
import type { Candidate, Subscription } from "../domain/model.js";
import type { SubscriptionsContext } from "./context.js";

export interface EvaluatedSubscription {
	subscription: Subscription;
	candidates: Candidate[];
	activeEpisodes?: ReadonlySet<number>;
	downloadStateKnown?: boolean;
	error: string | null;
	discovery?: NonNullable<Subscription["discovery"]>;
	locked: string[];
	policyRevision: string;
}

export function publishSubscriptionCandidates(
	context: SubscriptionsContext,
	publication: SourcePublication,
	results: readonly EvaluatedSubscription[],
	manual: boolean,
) {
	publication.commit(() => {
		// A stopped automatic owner must not prevent a shared manual source from publishing.
		const active = results.filter((result) => {
			const current = context.options.store.subscription(
				result.subscription.workKey,
			);
			return current && context.runnable(current);
		});
		if (!active.length) throw new SourceError("source_conflict");
		// No await between final checks and all writes. Newly reserved choices invalidate this evaluation.
		for (const result of active) {
			const current = context.options.store.subscription(
				result.subscription.workKey,
			);
			const locked =
				context.options.lockedCandidates?.(result.subscription.workKey) ?? [];
			if (current && context.profileScope(current) !== result.policyRevision) {
				context.options.logger.info(
					{
						event: "acquisition.selection_invalidated",
						workKey: current.workKey,
						reason: "profile_changed",
					},
					"Discarding choices prepared under an earlier profile policy.",
				);
				throw new SourceError("source_conflict");
			}
			if (
				!current ||
				!context.runnable(current) ||
				current.revision !== result.subscription.revision ||
				JSON.stringify(locked) !== JSON.stringify(result.locked)
			)
				throw new SourceError("source_conflict");
		}
		for (const result of active) {
			if (
				!context.options.store.updateCandidates(
					result.subscription,
					result.candidates,
					result.error,
					result.discovery,
				)
			)
				throw new SourceError("source_conflict");
			context.scheduling.collected(result, publication.snapshot, manual);
		}
	});
}
