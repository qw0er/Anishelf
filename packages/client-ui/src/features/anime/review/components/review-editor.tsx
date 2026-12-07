import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { CatalogReviewItem } from "../../../../shared/api/contracts.js";
import { useQueryScope } from "../../../../shared/api/queries.js";
import { buttonStyles } from "../../../../shared/components/ui/button.js";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "../../../../shared/components/ui/collapsible.js";
import { useMediaQuery } from "../../../../shared/hooks/use-media-query.js";
import { ErrorMessage } from "../../shared/components/error-message.js";
import { reviewQuery } from "../queries.js";
import { useReviewController } from "../use-review-controller.js";
import { AssociationPreview } from "./association-preview.js";
import { CandidateSelection } from "./candidate-selection.js";
import { DecisionBadge } from "./decision-badge.js";
import { MappingForm } from "./mapping-form.js";
import { ReidentifyAction } from "./reidentify-action.js";
import { RejectionPanel } from "./rejection-panel.js";
import { SourceSummary } from "./source-summary.js";
export function ReviewEditor({
	id,
	backUrl = "/review",
}: {
	id: string;
	backUrl?: string;
}) {
	const query = useQuery(reviewQuery(id, useQueryScope()));
	const { t } = useTranslation();
	const item = query.data;
	return (
		<div className="space-y-4">
			<header className="flex flex-wrap items-center justify-between gap-3">
				<div className="flex min-w-0 flex-1 items-center gap-2.5">
					<Link
						to={backUrl}
						aria-label={t("review.back")}
						className={buttonStyles(
							"outline",
							"size-9 shrink-0 rounded-full p-0",
							"icon",
						)}
					>
						<ArrowLeft className="size-4" aria-hidden="true" />
					</Link>
					{item ? (
						<div className="min-w-0 flex-1">
							<h1 className="truncate text-base font-bold tracking-tight sm:text-xl">
								{item.evidence.originalName}
							</h1>
							{item.relativePath !== item.evidence.originalName && (
								<p className="truncate text-xs text-muted-foreground">
									{item.relativePath}
								</p>
							)}
						</div>
					) : (
						<h1 className="truncate text-base font-bold tracking-tight sm:text-xl">
							{t("review.title")}
						</h1>
					)}
				</div>
				{item && (
					<div className="flex shrink-0 items-center gap-2">
						<DecisionBadge decision={item.decision} />
						{!item.available && (
							<span className="text-xs font-medium text-destructive">
								{t("anime.unavailable")}
							</span>
						)}
					</div>
				)}
			</header>
			{item ? (
				<MappingEditor key={id} item={item} />
			) : query.error ? (
				<ErrorMessage error={query.error} retry={() => void query.refetch()} />
			) : (
				<p role="status">{t("anime.loading")}</p>
			)}
		</div>
	);
}
function MappingEditor({ item }: { item: CatalogReviewItem }) {
	const { t } = useTranslation();
	const controller = useReviewController(item);
	const { reference, details, preview } = controller;
	const [evidenceOpen, setEvidenceOpen] = useState(false);
	const wide = useMediaQuery("(min-width: 64rem)");

	const evidenceAside = (
		<SourceSummary
			item={item}
			actions={
				<div className="space-y-2.5 border-t pt-3">
					<ReidentifyAction item={item} controller={controller} />
					<RejectionPanel item={item} controller={controller} />
				</div>
			}
		/>
	);

	return (
		<div className="grid min-w-0 items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
			<Collapsible
				className="min-w-0 lg:sticky lg:top-6"
				open={wide || evidenceOpen}
				onOpenChange={setEvidenceOpen}
			>
				<CollapsibleTrigger className="surface-low flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-semibold lg:hidden">
					<span className="flex items-center gap-2">
						<DecisionBadge decision={item.decision} />
						<span>
							{t(evidenceOpen ? "review.hideEvidence" : "review.showEvidence")}
						</span>
					</span>
					<ChevronDown
						className={`size-4 text-muted-foreground transition-transform ${evidenceOpen ? "rotate-180" : ""}`}
						aria-hidden="true"
					/>
				</CollapsibleTrigger>
				<CollapsibleContent keepMounted className="mt-2 lg:mt-0">
					{evidenceAside}
				</CollapsibleContent>
			</Collapsible>
			<div className="min-w-0 space-y-5">
				<CandidateSelection item={item} controller={controller} />
				{details.error && (
					<ErrorMessage
						error={details.error}
						retry={() => void details.refetch()}
					/>
				)}

				{reference && details.isPending && !details.error && (
					<p
						role="status"
						className="surface-panel text-sm text-muted-foreground"
					>
						{t("anime.loading")}
					</p>
				)}
				{!reference && (
					<div className="flex items-center gap-3 rounded-2xl border border-dashed bg-card/60 p-5 text-sm text-muted-foreground">
						<span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-foreground">
							2
						</span>
						<p>{t("review.chooseHint")}</p>
					</div>
				)}
				{details.data && reference && (
					<MappingForm item={item} controller={controller} />
				)}
				{preview && <AssociationPreview item={item} controller={controller} />}
			</div>
		</div>
	);
}
