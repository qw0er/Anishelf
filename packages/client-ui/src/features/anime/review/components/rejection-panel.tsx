import { ChevronDown, XCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { CatalogReviewItem } from "../../../../shared/api/contracts.js";
import { Button } from "../../../../shared/components/ui/button.js";
import { Checkbox } from "../../../../shared/components/ui/checkbox.js";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "../../../../shared/components/ui/collapsible.js";
import {
	FieldError,
	FieldLabel,
} from "../../../../shared/components/ui/field.js";
import { Input } from "../../../../shared/components/ui/input.js";
import type { ReviewController } from "../use-review-controller.js";

export function RejectionPanel({
	item,
	controller,
}: {
	item: CatalogReviewItem;
	controller: Pick<
		ReviewController,
		| "busy"
		| "decisionPending"
		| "decisionValidation"
		| "clearDecisionValidation"
		| "requestDecision"
		| "quickReject"
	>;
}) {
	const { t } = useTranslation();
	const {
		busy,
		decisionPending,
		decisionValidation,
		clearDecisionValidation,
		requestDecision,
		quickReject,
	} = controller;
	const existing = item.associations;
	return (
		<div className="space-y-2.5 text-sm">
			{existing.length === 0 && item.decision !== "rejected" && (
				<Button
					type="button"
					variant="danger-soft"
					size="sm"
					className="w-full"
					disabled={busy}
					aria-busy={decisionPending}
					onClick={() => quickReject()}
				>
					<XCircle className="size-3.5" aria-hidden="true" />
					{t("review.reject")}
				</Button>
			)}
			<Collapsible className="rounded-xl border bg-surface-low p-3 text-sm">
				<CollapsibleTrigger className="group flex w-full cursor-pointer items-center justify-between gap-2 text-xs font-medium text-muted-foreground hover:text-foreground">
					{t(
						existing.length ? "review.removeAction" : "review.rejectWithReason",
					)}
					<ChevronDown
						className="size-3.5 shrink-0 transition-transform group-data-open:rotate-180"
						aria-hidden="true"
					/>
				</CollapsibleTrigger>
				<CollapsibleContent keepMounted>
					<p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
						{t("review.rejectHint")}
					</p>
					<form
						className="mt-3 space-y-3"
						onChange={() => clearDecisionValidation()}
						onSubmit={(event) => {
							event.preventDefault();
							requestDecision(new FormData(event.currentTarget));
						}}
					>
						<label
							htmlFor="rejection-reason"
							className="block space-y-1.5 text-xs font-medium"
						>
							{t(
								existing.length
									? "review.rejectionReason"
									: "review.optionalRejectionReason",
							)}
							<Input
								id="rejection-reason"
								name="reason"
								maxLength={500}
								required={existing.length > 0}
							/>
						</label>
						{existing.length > 0 && (
							<div className="touch-control flex items-start gap-2 text-xs leading-relaxed">
								<Checkbox
									id="remove-association"
									name="remove"
									aria-invalid={Boolean(decisionValidation) || undefined}
									aria-describedby={
										decisionValidation ? "review-removal-error" : undefined
									}
								/>
								<FieldLabel
									className="touch-control flex-1 text-xs"
									htmlFor="remove-association"
								>
									{t("review.remove")}
								</FieldLabel>
							</div>
						)}
						<Button
							className="w-full"
							size="sm"
							type="submit"
							variant="danger-soft"
							disabled={busy}
						>
							{t(existing.length ? "review.removeAction" : "review.reject")}
						</Button>
					</form>
					<FieldError id="review-removal-error" className="mt-2">
						{decisionValidation}
					</FieldError>
				</CollapsibleContent>
			</Collapsible>
		</div>
	);
}
