import {
	ArrowDownWideNarrow,
	Search,
	SlidersHorizontal,
	X,
} from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../../../shared/components/ui/button.js";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "../../../../shared/components/ui/dialog.js";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "../../../../shared/components/ui/dropdown-menu.js";
import { Input } from "../../../../shared/components/ui/input.js";
import {
	NativeSelect,
	NativeSelectOption,
} from "../../../../shared/components/ui/native-select.js";
import { Tooltip } from "../../../../shared/components/ui/tooltip.js";
import type { activeLibraryFilters, LibraryFilters } from "../api.js";
import { libraryFilters, librarySearch } from "../api.js";

export function LibraryFiltersForm({
	filters,
	active,
	onFilters,
	viewingEnabled,
	actions,
}: {
	filters: LibraryFilters;
	active: ReturnType<typeof activeLibraryFilters>;
	onFilters(value: string): void;
	viewingEnabled: boolean;
	actions?: ReactNode;
}) {
	const { t } = useTranslation();
	const [search, setSearch] = useState(filters.query ?? "");
	const [year, setYear] = useState(filters.year ?? "");
	const [expanded, setExpanded] = useState(false);
	const applied = librarySearch(filters);
	const pending = useRef(applied);
	useEffect(() => {
		pending.current = applied;
	}, [applied]);
	function commit(value: string) {
		pending.current = value;
		onFilters(value);
	}
	useEffect(() => setSearch(filters.query ?? ""), [filters.query]);
	useEffect(() => setYear(filters.year ?? ""), [filters.year]);
	function change(key: string, value: string) {
		const next = new URLSearchParams(pending.current);
		if (value.trim()) next.set(key, value.trim());
		else next.delete(key);
		next.delete("page");
		commit(librarySearch(libraryFilters(next)));
	}
	const currentScope = filters.scope ?? "all";
	const currentStatus = viewingEnabled
		? (filters.viewingStatus ?? "watching")
		: "all";
	const quickStatuses = ["all", "watching", "completed", "planned"] as const;
	const allStatuses = [
		"all",
		"watching",
		"planned",
		"completed",
		"paused",
		"dropped",
		"rewatching",
		"untracked",
	] as const;
	const formatId = useId();
	const nonQueryFilterCount = active.filter((key) => key !== "query").length;
	return (
		<div className="space-y-3">
			<fieldset
				aria-label={t("anime.libraryControls")}
				className="library-toolbar action-row"
			>
				<form
					className="library-search order-1 min-w-0 flex-1 sm:max-w-md"
					onSubmit={(event) => {
						event.preventDefault();
						change("query", search);
					}}
				>
					<label htmlFor="anime-search" className="sr-only">
						{t("anime.search")}
					</label>
					<Search
						size={16}
						aria-hidden="true"
						className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
					/>
					<Input
						id="anime-search"
						name="query"
						placeholder={t("anime.search")}
						type="search"
						maxLength={200}
						value={search}
						onChange={(event) => setSearch(event.target.value)}
					/>
					<Tooltip content={t("anime.searchSubmit")}>
						<Button
							type="submit"
							variant="ghost"
							className="library-search-submit"
							aria-label={t("anime.searchSubmit")}
						>
							<Search aria-hidden="true" />
						</Button>
					</Tooltip>
				</form>
				<div className="segmented-control order-3 hidden sm:order-2 sm:inline-flex">
					{(["local", "all"] as const).map((scope) => (
						<button
							key={scope}
							type="button"
							aria-pressed={currentScope === scope}
							onClick={() => change("scope", scope)}
							className={`segmented-item cursor-pointer ${currentScope === scope ? "segmented-item-active" : ""}`}
						>
							{t(`trackingList.${scope}`)}
						</button>
					))}
				</div>
				<div className="order-4 flex w-full max-w-full items-center gap-1.5 overflow-x-auto no-scrollbar sm:order-3 sm:w-auto">
					{viewingEnabled &&
						quickStatuses.map((status) => {
							const selected = currentStatus === status;
							return (
								<button
									key={status}
									type="button"
									aria-pressed={selected}
									onClick={() => change("viewingStatus", status)}
									className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
										selected
											? "bg-ink text-ink-foreground"
											: "border bg-card text-muted-foreground hover:text-foreground"
									}`}
								>
									{t(
										status === "all"
											? "anime.allShort"
											: `trackingList.statuses.${status}`,
									)}
								</button>
							);
						})}
					<button
						type="button"
						onClick={() =>
							change("scope", currentScope === "local" ? "all" : "local")
						}
						className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors sm:hidden ${
							currentScope === "local"
								? "bg-ink text-ink-foreground"
								: "border bg-card text-muted-foreground"
						}`}
					>
						{t(`trackingList.${currentScope}`)}
					</button>
				</div>
				<div className="order-2 flex shrink-0 items-center gap-1.5 sm:order-4 sm:ml-auto sm:gap-2">
					<Button
						type="button"
						variant="outline"
						size="sm"
						className="relative size-10 rounded-full p-0 sm:h-9 sm:w-auto sm:gap-1.5 sm:rounded-[10px] sm:px-3"
						aria-label={t("anime.filters")}
						aria-expanded={expanded}
						onClick={() => setExpanded(true)}
					>
						<SlidersHorizontal className="size-4" aria-hidden="true" />
						<span className="hidden sm:inline">{t("anime.filters")}</span>
						{nonQueryFilterCount > 0 && (
							<span className="absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground tabular-nums sm:static sm:size-auto sm:bg-secondary sm:px-1.5 sm:text-[11px] sm:text-foreground">
								{nonQueryFilterCount}
							</span>
						)}
					</Button>
					<SortDropdown filters={filters} change={change} />
					{actions}
				</div>
			</fieldset>
			<Dialog open={expanded} onOpenChange={setExpanded}>
				<DialogContent className="sm:max-w-md">
					<DialogHeader className="text-left">
						<DialogTitle>{t("anime.filters")}</DialogTitle>
					</DialogHeader>
					<div className="space-y-5">
						<fieldset
							aria-label={t("trackingList.scope")}
							className="space-y-2"
						>
							<legend className="text-xs font-medium text-muted-foreground">
								{t("trackingList.scope")}
							</legend>
							<div className="segmented-control grid w-full grid-cols-2">
								{(["local", "all"] as const).map((scope) => (
									<button
										key={scope}
										type="button"
										aria-pressed={currentScope === scope}
										onClick={() => change("scope", scope)}
										className={`segmented-item cursor-pointer ${currentScope === scope ? "segmented-item-active" : ""}`}
									>
										{t(`trackingList.${scope}`)}
									</button>
								))}
							</div>
						</fieldset>
						<fieldset
							aria-label={t("anime.viewingStatus")}
							className="space-y-2"
						>
							<legend className="text-xs font-medium text-muted-foreground">
								{t("anime.viewingStatus")}
							</legend>
							<div className="flex flex-wrap gap-1.5">
								{allStatuses.map((status) => {
									const selected = currentStatus === status;
									return (
										<button
											key={status}
											type="button"
											disabled={!viewingEnabled}
											aria-pressed={selected}
											onClick={() => change("viewingStatus", status)}
											className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
												selected
													? "bg-ink font-semibold text-ink-foreground"
													: "bg-secondary text-muted-foreground hover:text-foreground"
											}`}
										>
											{t(
												status === "all"
													? "anime.allShort"
													: status === "untracked"
														? "trackingList.untracked"
														: `trackingList.statuses.${status}`,
											)}
										</button>
									);
								})}
							</div>
						</fieldset>
						<fieldset
							aria-label={t("anime.availability")}
							className="space-y-2"
						>
							<legend className="text-xs font-medium text-muted-foreground">
								{t("anime.availability")}
							</legend>
							<div className="segmented-control grid w-full grid-cols-3">
								{(
									[
										["", "anime.allShort"],
										["available", "anime.availableShort"],
										["unavailable", "anime.unavailableShort"],
									] as const
								).map(([value, labelKey]) => {
									const selected = (filters.availability ?? "") === value;
									return (
										<button
											key={value || "all"}
											type="button"
											aria-pressed={selected}
											onClick={() => change("availability", value)}
											className={`segmented-item cursor-pointer ${selected ? "segmented-item-active" : ""}`}
										>
											{t(labelKey)}
										</button>
									);
								})}
							</div>
						</fieldset>
						<div className="grid grid-cols-2 gap-3">
							<label
								htmlFor={formatId}
								className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-muted-foreground"
							>
								<span>{t("anime.format")}</span>
								<NativeSelect
									id={formatId}
									className="h-10 rounded-[10px] border-transparent bg-secondary pr-8 pl-3 text-sm font-normal text-foreground focus-visible:border-ring focus-visible:bg-card dark:bg-secondary dark:hover:bg-secondary"
									value={filters.format ?? ""}
									onChange={(event) => change("format", event.target.value)}
								>
									<NativeSelectOption value="">
										{t("anime.allFormats")}
									</NativeSelectOption>
									{[
										"TV",
										"TV_SHORT",
										"MOVIE",
										"SPECIAL",
										"OVA",
										"ONA",
										"MUSIC",
									].map((value) => (
										<NativeSelectOption key={value} value={value}>
											{value.replaceAll("_", " ")}
										</NativeSelectOption>
									))}
								</NativeSelect>
							</label>
							<label
								htmlFor="anime-year"
								className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-muted-foreground"
							>
								<span>{t("anime.year")}</span>
								<Input
									id="anime-year"
									type="number"
									min={1}
									max={9999}
									placeholder={t("anime.yearPlaceholder")}
									className="h-10 rounded-[10px] border-transparent bg-secondary px-3 text-sm font-normal text-foreground focus-visible:border-ring focus-visible:bg-card"
									value={year}
									onChange={(event) => setYear(event.target.value)}
									onBlur={(event) => {
										if (event.currentTarget.validity.valid)
											change("year", year);
										else event.currentTarget.reportValidity();
									}}
									onKeyDown={(event) => {
										if (event.key === "Enter") {
											event.preventDefault();
											if (event.currentTarget.validity.valid)
												change("year", year);
										}
									}}
								/>
							</label>
						</div>
					</div>
					<DialogFooter className="flex-row gap-2 border-t pt-4 sm:justify-end">
						<Button
							type="button"
							variant="outline"
							className="flex-1 sm:flex-none"
							onClick={() => {
								commit(
									librarySearch({
										sort: filters.sort,
										page: 1,
										viewingStatus: "all",
										...(filters.scope ? { scope: filters.scope } : {}),
									}),
								);
								setExpanded(false);
							}}
						>
							{t("anime.clear")}
						</Button>
						<Button
							type="button"
							className="flex-1 sm:flex-none"
							onClick={() => setExpanded(false)}
						>
							{t("actions.close")}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
			{active.length > 0 && (
				<fieldset
					className="flex flex-wrap items-center gap-2"
					aria-label={t("anime.activeFilters")}
				>
					{active.map((key) => (
						<Button
							size="sm"
							key={key}
							variant="secondary"
							className="max-w-full rounded-full"
							aria-label={t("anime.removeFilter", {
								filter: t(
									key === "query"
										? "anime.search"
										: key === "viewingStatus"
											? "trackingList.viewingState"
											: `anime.${key}`,
								),
							})}
							onClick={() => change(key, key === "viewingStatus" ? "all" : "")}
						>
							<span className="truncate">
								{key === "viewingStatus"
									? t(
											filters.viewingStatus === "untracked"
												? "trackingList.untracked"
												: `trackingList.statuses.${filters.viewingStatus}`,
										)
									: key === "availability"
										? t(`anime.${filters.availability}`)
										: key === "format"
											? filters.format?.replaceAll("_", " ")
											: key === "year"
												? `${t("anime.year")}: ${filters.year}`
												: filters[key]}
							</span>
							<X size={12} aria-hidden="true" />
						</Button>
					))}
					<Button
						size="sm"
						variant="ghost"
						onClick={() =>
							commit(
								librarySearch({
									sort: filters.sort,
									page: 1,
									viewingStatus: "all",
									...(filters.scope ? { scope: filters.scope } : {}),
								}),
							)
						}
					>
						{t("anime.clear")}
					</Button>
				</fieldset>
			)}
		</div>
	);
}

function SortDropdown({
	filters,
	change,
}: {
	filters: LibraryFilters;
	change(key: string, value: string): void;
}) {
	const { t } = useTranslation();
	return (
		<DropdownMenu>
			<Tooltip content={t("anime.sort")}>
				<DropdownMenuTrigger
					render={
						<Button
							variant="outline"
							size="sm"
							aria-label={t("anime.sort")}
							className="size-10 rounded-full p-0 sm:h-9 sm:w-auto sm:gap-1.5 sm:rounded-[10px] sm:px-3"
						/>
					}
				>
					<ArrowDownWideNarrow className="size-4" aria-hidden="true" />
					<span className="hidden sm:inline">
						{t(
							`anime.${filters.sort === "unwatched" ? "unwatchedSort" : filters.sort === "updated" ? "updatedSort" : filters.sort === "title" ? "titleSort" : "recentSort"}`,
						)}
					</span>
				</DropdownMenuTrigger>
			</Tooltip>
			<DropdownMenuContent>
				<DropdownMenuRadioGroup
					value={filters.sort}
					onValueChange={(value: string) => change("sort", value)}
					aria-label={t("anime.sort")}
				>
					{(["unwatched", "updated", "title", "recent"] as const).map(
						(value) => (
							<DropdownMenuRadioItem key={value} value={value}>
								{t(`anime.${value}Sort`)}
							</DropdownMenuRadioItem>
						),
					)}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
