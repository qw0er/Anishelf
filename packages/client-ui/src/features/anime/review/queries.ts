import { queryOptions } from "@tanstack/react-query";
import { boundedSignal } from "../../../shared/api/queries.js";
import { getReview, getReviewGroup, getReviews } from "./api.js";

export const reviewsQuery = (
	decision: string,
	page: number,
	scope: string,
	{ includeUnavailable }: { includeUnavailable: boolean },
) =>
	queryOptions({
		queryKey: ["catalog", scope, "reviews", decision, page, includeUnavailable],
		queryFn: ({ signal }) =>
			getReviews(decision, page, {
				includeUnavailable,
				signal: boundedSignal(signal),
			}),
	});
export const reviewQuery = (id: string, scope: string) =>
	queryOptions({
		queryKey: ["catalog", scope, "review", id],
		queryFn: ({ signal }) => getReview(id, { signal: boundedSignal(signal) }),
	});
export const reviewGroupQuery = (id: string, page: number, scope: string) =>
	queryOptions({
		queryKey: ["catalog", scope, "review-group", id, page],
		queryFn: ({ signal }) =>
			getReviewGroup(id, page, { signal: boundedSignal(signal) }),
	});
