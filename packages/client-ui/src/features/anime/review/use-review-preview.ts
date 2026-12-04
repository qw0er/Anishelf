import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import type {
	CatalogConfirmationResponse,
	CatalogPreviewResponse,
} from "../../../shared/api/contracts.js";
import { toast } from "../../../shared/components/ui/toast.js";
import { confirmMapping, previewMapping } from "./api.js";
import { reportReviewFailure } from "./feedback.js";

export function useReviewPreview({
	noticeId,
	canReplace = true,
	onConfirmed,
	onError,
}: {
	noticeId: string;
	canReplace?: boolean;
	onConfirmed(result: CatalogConfirmationResponse): Promise<void>;
	onError?(error: Error): void;
}) {
	const [draft, setDraft] = useState<{
		preview: CatalogPreviewResponse;
		operationKey: string;
	} | null>(null);
	const [replace, setReplace] = useState(false);
	const preview = draft?.preview ?? null;
	const replacement = Boolean(preview?.rows.some((row) => row.before.length));
	const reportFailure = (error: Error) => {
		reportReviewFailure(noticeId, error);
		onError?.(error);
	};
	const previewAction = useMutation({
		onMutate: () => toast.close(noticeId),
		onError: reportFailure,
		mutationFn: previewMapping,
		onSuccess: (value) => {
			setDraft({ preview: value, operationKey: crypto.randomUUID() });
			setReplace(false);
		},
	});
	const confirmAction = useMutation({
		onMutate: () => toast.close(noticeId),
		onError: reportFailure,
		mutationFn: () => {
			if (!draft || (replacement && (!canReplace || !replace)))
				throw new Error("No confirmable preview");
			return confirmMapping({
				previewId: draft.preview.id,
				operationKey: draft.operationKey,
				replace: canReplace && replacement && replace,
			});
		},
		onSuccess: async (result) => {
			setDraft(null);
			await onConfirmed(result);
		},
	});
	return {
		preview,
		replace,
		replacement,
		clearPreview: () => setDraft(null),
		previewPending: previewAction.isPending,
		confirmPending: confirmAction.isPending,
		previewMapping: previewAction.mutate,
		allowReplacement: setReplace,
		confirm: () => confirmAction.mutate(),
	};
}
