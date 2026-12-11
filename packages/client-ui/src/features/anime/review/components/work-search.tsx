import { Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "../../../../shared/components/ui/button.js";
import { FieldError } from "../../../../shared/components/ui/field.js";
import { Input } from "../../../../shared/components/ui/input.js";
import {
	NativeSelect,
	NativeSelectOption,
} from "../../../../shared/components/ui/native-select.js";
import {
	calculateTotalPages,
	PaginationControls,
} from "../../../../shared/components/ui/pagination-controls.js";
import { ErrorMessage } from "../../shared/components/error-message.js";

import type { ReviewWorkSelection } from "../use-review-work-selection.js";

export function ReviewWorkSearch({
	controller,
	busy,
	initialSearch,
}: {
	controller: ReviewWorkSelection;
	busy: boolean;
	initialSearch?: string;
}) {
	const { t } = useTranslation();
	const {
		searchProvider,
		providersQuery,
		changeSearchProvider,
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
		<>
			<div className="space-y-4">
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
						<NativeSelectOption value="">
							{t("metadataSource.default")}
						</NativeSelectOption>
						{providersQuery.data?.map((provider) => (
							<NativeSelectOption key={provider.key} value={provider.key}>
								{provider.name}
							</NativeSelectOption>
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
								defaultValue={initialSearch}
								maxLength={200}
								placeholder={t("review.searchPlaceholder")}
								disabled={busy}
								required
							/>
						</label>
						<Button type="submit" variant="outline" disabled={busy}>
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
								totalPages={calculateTotalPages(
									searchQuery.data.data.total,
									searchQuery.data.data.perPage,
								)}
								fetching={searchQuery.isFetching}
								hasNextPage={searchQuery.data.data.hasNextPage}
								onPage={changeSearchPage}
								label={t("review.search")}
							/>
						</>
					)}
				</section>
			)}
		</>
	);
}
