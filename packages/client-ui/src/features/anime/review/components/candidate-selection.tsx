import { Check, Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { CatalogReviewItem } from "../../../../shared/api/contracts.js";
import { Button } from "../../../../shared/components/ui/button.js";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "../../../../shared/components/ui/collapsible.js";
import { FieldError } from "../../../../shared/components/ui/field.js";
import { Input } from "../../../../shared/components/ui/input.js";
import { NativeSelect } from "../../../../shared/components/ui/native-select.js";
import { PaginationControls } from "../../../../shared/components/ui/pagination-controls.js";
import { ErrorMessage } from "../../shared/components/error-message.js";
import type { ReviewController } from "../use-review-controller.js";

export function CandidateSelection({
	item,
	controller,
}: {
	item: CatalogReviewItem;
	controller: Pick<
		ReviewController,
		| "searchProvider"
		| "providersQuery"
		| "changeSearchProvider"
		| "reference"
		| "busy"
		| "search"
		| "searchPage"
		| "searchQuery"
		| "selectWork"
		| "searchWorks"
		| "lookupWork"
		| "lookupValidation"
		| "changeSearchPage"
	>;
}) {
	const { t } = useTranslation();
	const {
		searchProvider,
		providersQuery,
		changeSearchProvider,
		reference,
		busy,
		search,
		searchPage,
		searchQuery,
		selectWork,
		searchWorks,
		lookupWork,
		lookupValidation,
		changeSearchPage,
	} = controller;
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
				<div className="flex items-center gap-2 text-sm font-medium">
					<Search className="size-4 text-muted-foreground" aria-hidden="true" />
					{t("review.findAnother")}
				</div>
				<label
					htmlFor="review-search-provider"
					className="block space-y-1.5 text-sm"
				>
					{t("metadataSource.source")}
					<NativeSelect
						id="review-search-provider"
						value={searchProvider}
						disabled={busy || !providersQuery.data}
						onChange={(event) => changeSearchProvider(event.target.value)}
					>
						<option value="">{t("metadataSource.default")}</option>
						{providersQuery.data?.map((provider) => (
							<option key={provider.key} value={provider.key}>
								{provider.name}
							</option>
						))}
					</NativeSelect>
				</label>
				{providersQuery.isError && (
					<ErrorMessage
						error={providersQuery.error}
						retry={() => void providersQuery.refetch()}
					/>
				)}
				<div className="grid min-w-0 items-start gap-4 xl:grid-cols-2">
					<form
						className="flex min-w-0 items-end gap-2"
						onSubmit={(event) => {
							event.preventDefault();
							searchWorks(
								String(
									new FormData(event.currentTarget).get("search") ?? "",
								).trim(),
							);
						}}
					>
						<label
							htmlFor="candidate-search"
							className="min-w-0 flex-1 space-y-1.5 field-label"
						>
							{t("review.search")}
							<Input
								id="candidate-search"
								name="search"
								maxLength={200}
								placeholder={t("review.searchPlaceholder")}
								disabled={busy}
								required
							/>
						</label>
						<Button type="submit" disabled={busy}>
							{t("review.searchAction")}
						</Button>
					</form>
					<form
						className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2"
						onSubmit={(event) => {
							event.preventDefault();
							lookupWork(
								String(
									new FormData(event.currentTarget).get("providerReference") ??
										"",
								).trim(),
							);
						}}
					>
						<label
							htmlFor="provider-id"
							className="min-w-0 flex-1 space-y-1.5 field-label"
						>
							{t("review.providerId")}
							<Input
								id="provider-id"
								aria-invalid={Boolean(lookupValidation) || undefined}
								aria-describedby={
									lookupValidation ? "review-lookup-error" : undefined
								}
								name="providerReference"
								disabled={busy}
								required
							/>
						</label>
						<Button type="submit" variant="outline" disabled={busy}>
							{t("review.lookup")}
						</Button>
						<FieldError id="review-lookup-error" className="col-span-2">
							{lookupValidation}
						</FieldError>
					</form>
				</div>
			</div>
			{search && (
				<section className="space-y-3">
					{searchQuery.error && (
						<ErrorMessage
							error={searchQuery.error}
							retry={() => void searchQuery.refetch()}
						/>
					)}
					{searchQuery.isPending && !searchQuery.error && (
						<p role="status">{t("anime.loading")}</p>
					)}
					{searchQuery.data && (
						<>
							<ul className="space-y-2">
								{searchQuery.data.data.items.map((candidate) => (
									<li
										key={`${candidate.reference.id}`}
										className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
									>
										<p className="min-w-0 flex-1 wrap-anywhere">
											{candidate.displayTitle ??
												candidate.titles[0]?.value ??
												t("anime.unknown")}{" "}
											· {candidate.format ?? t("anime.unknown")} ·{" "}
											{candidate.year ?? t("anime.unknown")} ·{" "}
											{providersQuery.data?.find(
												(source) => source.key === candidate.provider,
											)?.name ?? candidate.provider}
										</p>
										<Button
											disabled={busy}
											variant="outline"
											onClick={() => {
												selectWork(candidate.reference);
											}}
										>
											{t("review.select")}
										</Button>
									</li>
								))}
							</ul>
							{!searchQuery.data.data.items.length && (
								<p>{t("anime.noResults")}</p>
							)}
							<PaginationControls
								page={searchPage}
								fetching={searchQuery.isFetching}
								hasNextPage={searchQuery.data.data.hasNextPage}
								onPage={changeSearchPage}
								label={t("review.search")}
							/>
						</>
					)}
				</section>
			)}
		</section>
	);
}
