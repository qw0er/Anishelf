import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { CatalogReviewItem } from "../../../../shared/api/contracts.js";
import { Button } from "../../../../shared/components/ui/button.js";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "../../../../shared/components/ui/collapsible.js";
import type { ReviewController } from "../use-review-controller.js";

import { ReviewWorkSearch } from "./work-search.js";
export function CandidateSelection({
	item,
	controller,
}: {
	item: CatalogReviewItem;
	controller: ReviewController;
}) {
	const { t } = useTranslation();
	const { reference, busy, selectWork } = controller;
	return (
		<section className="min-w-0 space-y-5 surface-panel">
			<div className="flex items-center gap-2.5">
				<span className="flex size-6 items-center justify-center rounded-full bg-ink text-xs font-bold text-ink-foreground">
					1
				</span>
				<h2 className="section-title">{t("review.chooseWork")}</h2>
			</div>
			<section className="space-y-3">
				<h3 className="text-sm font-medium text-muted-foreground">
					{t("review.candidates")}
				</h3>
				{item.proposals.length === 0 && <p>{t("review.noCandidates")}</p>}
				<ul
					className={`grid gap-3 ${item.proposals.length > 1 ? "sm:grid-cols-2" : ""}`}
				>
					{item.proposals.map((proposal) => {
						const candidate = proposal.candidate;
						const selected = reference?.id === candidate.work.reference.id;
						const warnings = [
							...candidate.conflicts,
							...proposal.mapping.unresolved,
						];
						return (
							<li
								key={candidate.work.reference.id}
								className={`flex min-w-0 flex-col gap-3 rounded-xl border p-4 transition-colors ${selected ? "border-primary bg-nav-active" : "bg-surface-low"}`}
							>
								<div className="flex items-start justify-between gap-2">
									<div className="min-w-0 space-y-1">
										<p className="font-medium wrap-anywhere">
											{candidate.work.displayTitle ?? candidate.work.titles[0]}
										</p>
										<p className="text-xs text-muted-foreground">
											{candidate.work.format ?? t("anime.unknown")} ·{" "}
											{candidate.work.year ?? t("anime.unknown")}
										</p>
									</div>
									<span
										title={t("review.rank", { score: candidate.score })}
										className="shrink-0 rounded-md bg-muted px-2 py-1 text-xs font-medium"
									>
										{t("review.score", { score: candidate.score })}
									</span>
								</div>
								{warnings.length > 0 && (
									<ul className="space-y-1 rounded-lg bg-warning/10 p-2.5 text-sm leading-relaxed text-warning">
										{warnings.map((reason) => (
											<li className="wrap-anywhere" key={reason}>
												{reason}
											</li>
										))}
									</ul>
								)}
								<Collapsible className="text-xs text-muted-foreground">
									<CollapsibleTrigger className="cursor-pointer">
										{t("review.matchDetails")}
									</CollapsibleTrigger>
									<CollapsibleContent keepMounted>
										<ul className="mt-2 space-y-1 leading-relaxed">
											{[
												...candidate.reasons,
												...(candidate.assumptions ?? []),
											].map((reason) => (
												<li className="wrap-anywhere" key={reason}>
													{reason}
												</li>
											))}
										</ul>
										<p className="mt-2">
											{t("review.rank", { score: candidate.score })}
										</p>
									</CollapsibleContent>
								</Collapsible>
								<Button
									className="mt-auto w-full"
									variant={selected ? "secondary" : "outline"}
									aria-pressed={selected}
									disabled={busy}
									onClick={() => {
										selectWork(candidate.work.reference);
									}}
								>
									{selected && <Check className="size-4" aria-hidden="true" />}
									{t(selected ? "review.selected" : "review.select")}
								</Button>
							</li>
						);
					})}
				</ul>
			</section>

			<div className="space-y-4 border-t pt-4">
				<ReviewWorkSearch controller={controller} busy={busy} />
			</div>
		</section>
	);
}
