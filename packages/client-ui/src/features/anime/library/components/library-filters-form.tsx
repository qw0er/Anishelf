import {
	ArrowDownWideNarrow,
	Search,
	SlidersHorizontal,
	X,
} from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActionButton } from "../../../../shared/components/ui/action-button.js";
import { Button } from "../../../../shared/components/ui/button.js";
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
	return (
		<div className="space-y-3">
			<fieldset
				aria-label={t("anime.libraryControls")}
				className="library-toolbar action-row"
			>
				<form
					className="library-search"
					onSubmit={(event) => {
						event.preventDefault();
						change("query", search);
					}}
				>
					<label htmlFor="anime-search" className="sr-only">
						{t("anime.search")}
					</label>
					<Search
						size={15}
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
							<Search size={15} aria-hidden="true" />
						</Button>
					</Tooltip>
				</form>
				<div className="segmented-control">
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
				{viewingEnabled && (
					<div className="flex max-w-full items-center gap-1.5 overflow-x-auto no-scrollbar">
						{quickStatuses.map((status) => {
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
											? "trackingList.allStatuses"
											: `trackingList.statuses.${status}`,
									)}
								</button>
							);
						})}
					</div>
				)}
				<div className="flex items-center gap-2 sm:ml-auto">
					<ActionButton
						icon={SlidersHorizontal}
						label={t("anime.filters")}
						variant="outline"
						aria-expanded={expanded}
						aria-controls="catalog-filters"
						onClick={() => setExpanded(!expanded)}
					/>
					<DropdownMenu>
						<Tooltip content={t("anime.sort")}>
							<DropdownMenuTrigger
								render={
									<Button
										variant="outline"
										aria-label={t("anime.sort")}
										className="responsive-action"
									/>
								}
							>
								<ArrowDownWideNarrow size={16} aria-hidden="true" />
								<span className="responsive-action-label">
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
					{actions}
				</div>
			</fieldset>
			<div id="catalog-filters" hidden={!expanded}>
				<div className="surface-panel grid gap-4 sm:grid-cols-2">
					<FilterSelect
						label={t("trackingList.scope")}
						value={filters.scope ?? "all"}
						onChange={(value) => change("scope", value)}
						options={[
							{ value: "local", label: t("trackingList.local") },
							{ value: "all", label: t("trackingList.all") },
						]}
					/>
					<FilterSelect
						label={t("trackingList.viewingState")}
						value={
							viewingEnabled ? (filters.viewingStatus ?? "watching") : "all"
						}
						disabled={!viewingEnabled}
						onChange={(value) => change("viewingStatus", value)}
						options={[
							{ value: "all", label: t("trackingList.allStatuses") },
							...[
								"watching",
								"planned",
								"completed",
								"paused",
								"dropped",
								"rewatching",
								"untracked",
							].map((value) => ({
								value,
								label: t(
									value === "untracked"
										? "trackingList.untracked"
										: `trackingList.statuses.${value}`,
								),
							})),
						]}
					/>
					<FilterSelect
						label={t("anime.format")}
						value={filters.format ?? ""}
						onChange={(value) => change("format", value)}
						options={[
							{ value: "", label: t("anime.allFormats") },
							...[
								"TV",
								"TV_SHORT",
								"MOVIE",
								"SPECIAL",
								"OVA",
								"ONA",
								"MUSIC",
							].map((value) => ({ value, label: value.replaceAll("_", " ") })),
						]}
					/>
					<label htmlFor="anime-year" className="space-y-1 text-sm">
						{t("anime.year")}
						<Input
							id="anime-year"
							type="number"
							min={1}
							max={9999}
							value={year}
							onChange={(event) => setYear(event.target.value)}
							onBlur={(event) => {
								if (event.currentTarget.validity.valid) change("year", year);
								else event.currentTarget.reportValidity();
							}}
							onKeyDown={(event) => {
								if (event.key === "Enter") {
									event.preventDefault();
									if (event.currentTarget.validity.valid) change("year", year);
								}
							}}
						/>
					</label>
					<FilterSelect
						label={t("anime.availability")}
						value={filters.availability ?? ""}
						onChange={(value) => change("availability", value)}
						options={[
							{ value: "", label: t("anime.allAvailability") },
							{ value: "available", label: t("anime.available") },
							{ value: "unavailable", label: t("anime.unavailable") },
						]}
					/>
				</div>
			</div>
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
							className="max-w-full"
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

function FilterSelect({
	label,
	value,
	options,
	onChange,
	disabled,
}: {
	label: string;
	value: string;
	options: readonly { value: string; label: string }[];
	onChange(value: string): void;
	disabled?: boolean;
}) {
	const id = useId();
	return (
		<label
			htmlFor={id}
			className="flex min-w-0 flex-col gap-2 text-sm font-medium"
		>
			{label}
			<NativeSelect
				id={id}
				className="form-select w-full font-normal"
				value={value}
				disabled={disabled}
				onChange={(event) => onChange(event.target.value)}
			>
				{options.map((option) => (
					<NativeSelectOption key={option.value} value={option.value}>
						{option.label}
					</NativeSelectOption>
				))}
			</NativeSelect>
		</label>
	);
}
