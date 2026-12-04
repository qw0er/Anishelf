import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import type { CatalogReviewItem } from "../../../shared/api/contracts.js";
import { useQueryScope } from "../../../shared/api/queries.js";
import { toast } from "../../../shared/components/ui/toast.js";
import { invalidateAnimeQueries } from "../shared/query-keys.js";
import { decideReview, reidentifyReview } from "./api.js";
import { reportReviewFailure } from "./feedback.js";
import { parseMapping } from "./mapping.js";
import { reviewQuery } from "./queries.js";
import { useReviewPreview } from "./use-review-preview.js";
import { useReviewWorkSelection } from "./use-review-work-selection.js";

export function useReviewController(item: CatalogReviewItem) {
	const { t } = useTranslation();
	const client = useQueryClient();
	const scope = useQueryScope();
	const navigate = useNavigate();
	const noticeId = `review-operation:${item.id}`;
	useEffect(() => () => toast.close(noticeId), [noticeId]);
	const [decisionValidation, setDecisionValidation] = useState<string | null>(
		null,
	);
	const [validation, setValidation] = useState<string | null>(null);
	const invalidate = async () => {
		await invalidateAnimeQueries(client, "local");
	};
	const mapping = useReviewPreview({
		noticeId,
		onConfirmed: async (value) => {
			toast.add({
				id: noticeId,
				type: "success",
				title: t("review.saved"),
				actionProps: {
					children: t("review.openWork"),
					onClick: () => {
						void navigate(`/anime/${encodeURIComponent(value.workId)}`);
					},
				},
			});
			await invalidate();
		},
	});
	const selection = useReviewWorkSelection({
		noticeId,
		initialReference: item.available
			? (item.associations[0]?.reference ??
				item.recognizedWork?.reference ??
				null)
			: null,
		onSelection: clearPreview,
	});
	const decisionAction = useMutation({
		onMutate: () => toast.close(noticeId),
		onError: (error) => reportReviewFailure(noticeId, error),
		mutationFn: ({ reason, remove }: { reason: string; remove: boolean }) =>
			decideReview(item.id, item.revision, reason, remove),
		onSuccess: async (_result, variables) => {
			mapping.clearPreview();
			setDecisionValidation(null);
			toast.add({
				id: noticeId,
				type: "success",
				title: t(
					variables.remove ? "review.removalSaved" : "review.rejectionSaved",
				),
			});
			await invalidate();
		},
	});
	const reidentifyAction = useMutation({
		onMutate: () => toast.close(noticeId),
		mutationFn: () => reidentifyReview(item.id, item.revision),
		onError: (error) => reportReviewFailure(noticeId, error),
		onSuccess: async (value) => {
			selection.selectWork(
				value.associations[0]?.reference ??
					value.recognizedWork?.reference ??
					null,
			);
			const key = reviewQuery(item.id, scope).queryKey;
			await client.cancelQueries({ queryKey: key });
			client.setQueryData(key, value);
			toast.add({
				id: noticeId,
				type: value.metadataStatus === "failed" ? "error" : "success",
				title: t(
					value.metadataStatus === "failed"
						? "review.reidentifyFailed"
						: value.decision === "confirmed"
							? "review.reidentifyAdded"
							: "review.reidentifyCompleted",
				),
			});
			await invalidate();
		},
	});
	const busy =
		selection.lookupPending ||
		mapping.previewPending ||
		mapping.confirmPending ||
		decisionAction.isPending ||
		reidentifyAction.isPending;
	function clearPreview() {
		mapping.clearPreview();
		setValidation(null);
	}

	function requestPreview(form: FormData) {
		setValidation(null);
		if (!selection.reference) return;
		const request = parseMapping(form, item, selection.reference);
		if (!request) {
			setValidation(t("review.invalidMapping"));
			return;
		}
		mapping.previewMapping(request);
	}
	function requestDecision(form: FormData) {
		if (item.associations.length && !form.has("remove")) {
			setDecisionValidation(t("review.removeRequired"));
			return;
		}
		decisionAction.mutate({
			reason: String(form.get("reason") ?? "").trim(),
			remove: item.associations.length > 0,
		});
	}
	function quickReject() {
		if (item.associations.length > 0) return;
		console.info("[Review] Quick rejection requested.", { id: item.id });
		decisionAction.mutate({ reason: "", remove: false });
	}
	return {
		...selection,
		...mapping,
		validation,
		decisionValidation,
		busy,
		reidentifyPending: reidentifyAction.isPending,
		decisionPending: decisionAction.isPending,
		reidentify: () => reidentifyAction.mutate(),
		requestPreview,
		requestDecision,
		quickReject,
		clearPreview,
		clearDecisionValidation: () => setDecisionValidation(null),
	};
}
export type ReviewController = ReturnType<typeof useReviewController>;
