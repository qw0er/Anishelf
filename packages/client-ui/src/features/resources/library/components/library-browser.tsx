import { useQuery } from "@tanstack/react-query";
import { ChevronRight, FileVideo, Folder, Play } from "lucide-react";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import type {
	DirectoryResponse,
	ResourceCommand,
	ResourceDto,
} from "../../../../shared/api/contracts.js";
import {
	boundedSignal,
	useQueryScope,
} from "../../../../shared/api/queries.js";
import { EmptyState } from "../../../../shared/components/empty-state.js";
import { PageHeader } from "../../../../shared/components/page-header.js";
import { buttonStyles } from "../../../../shared/components/ui/button.js";
import { SearchInputGroup } from "../../../../shared/components/ui/input-group.js";
import {
	NativeSelect,
	NativeSelectOption,
} from "../../../../shared/components/ui/native-select.js";
import { RowMenuTarget } from "../../../../shared/components/ui/row-actions-menu.js";
import { Tooltip } from "../../../../shared/components/ui/tooltip.js";
import { directoryPath, filePath } from "../../../../shared/navigation.js";
import { summariesQuery } from "../../../media/public.js";
import type { FileActionSlot } from "../../public.js";
import { searchDirectory } from "../api.js";
import { formatFileSize } from "../format-file-size.js";
import type { LibraryScanState } from "../public.js";
import { sortDirectoryEntries } from "../sort-directory-entries.js";
import LibraryScan, { LibraryScanActions } from "./library-scan.js";

import {
	ResourceOperationDialog,
	ResourceOperationItems,
	ResourceOperationMenu,
} from "./resource-operations.js";

export default function LibraryBrowser({
	listing,
	scan,
	subNavigation,
	renderFileActions,
	identificationStatus,
	onFileIdsChange,
}: {
	listing: DirectoryResponse;
	scan: LibraryScanState;
	subNavigation?: ReactNode;
	renderFileActions?: FileActionSlot;
	identificationStatus?: ReactNode;
	onFileIdsChange?: (ids: string[]) => void;
}) {
	const { t, i18n } = useTranslation();
	const [operation, setOperation] = useState<{
		entry: ResourceDto;
		action: ResourceCommand["action"];
	} | null>(null);
	const [search, setSearch] = useState("");
	const [debouncedSearch, setDebouncedSearch] = useState("");
	const [sort, setSort] = useState("default");
	useEffect(() => {
		const timer = setTimeout(() => setDebouncedSearch(search.trim()), 250);
		return () => clearTimeout(timer);
	}, [search]);
	const { hash } = useLocation();
	const focusedRow = useRef<HTMLLIElement>(null);
	useEffect(() => {
		if (!hash || !focusedRow.current) return;
		focusedRow.current.scrollIntoView?.({ block: "center" });
		focusedRow.current.focus({ preventScroll: true });
	}, [hash]);
	const parentId = listing.directory.parentId;
	const scope = useQueryScope();
	const term = search.trim();
	const searchQuery = useQuery({
		queryKey: [
			"directory-search",
			scope,
			scan.library?.revision,
			listing.directory.id,
			debouncedSearch,
		],
		queryFn: ({ signal }) =>
			searchDirectory(listing.directory.id, debouncedSearch, {
				signal: boundedSignal(signal),
			}),
		enabled: Boolean(debouncedSearch) && debouncedSearch === term,
	});
	const searching =
		Boolean(term) && (term !== debouncedSearch || searchQuery.isPending);
	const results =
		term && term === debouncedSearch ? searchQuery.data?.items : undefined;
	const visibleListing = {
		...listing,
		children: term
			? (results?.map((item) => item.resource) ?? [])
			: listing.children,
	};
	const paths = new Map(
		results?.map(({ resource, parentPath }) => [resource.id, parentPath]) ?? [],
	);
	const ids = visibleListing.children
		.filter((entry) => entry.kind === "file")
		.map((file) => file.id);
	const idsKey = JSON.stringify(ids);
	useEffect(() => {
		onFileIdsChange?.(JSON.parse(idsKey) as string[]);
	}, [idsKey, onFileIdsChange]);
	const summaries = useQuery({
		...summariesQuery(scope, ids),
		enabled: ids.length > 0,
	});
	const setupRequired = scan.settings?.resourceRoots.length === 0;
	const children = sortDirectoryEntries(visibleListing.children, sort);
	const crumbs = listing.breadcrumbs?.length
		? listing.breadcrumbs
		: parentId !== null
			? [
					{
						kind: "directory" as const,
						id: parentId,
						parentId: null,
						name: t("navigation.parentDirectory"),
					},
					listing.directory,
				]
			: [listing.directory];
	return (
		<section className="stack-page" aria-label={t("library.filesLabel")}>
			<PageHeader
				title={t("app.files")}
				description={t("library.directoryTitle", {
					name: listing.directory.name,
				})}
				actions={<LibraryScanActions {...scan} />}
			/>
			{subNavigation && <div>{subNavigation}</div>}
			<LibraryScan {...scan} />
			{operation && (
				<ResourceOperationDialog
					key={`${operation.entry.id}:${operation.action}`}
					{...operation}
					onClose={() => setOperation(null)}
				/>
			)}
			{identificationStatus}
			{!setupRequired && (
				<div className="surface-panel space-y-4">
					<div className="space-y-3 border-b pb-4">
						<nav
							aria-label={t("library.breadcrumbs")}
							className="flex items-center gap-1 overflow-x-auto text-xs font-medium no-scrollbar"
						>
							{crumbs.map((crumb, index) => {
								const isCurrent = index === crumbs.length - 1;
								return (
									<Fragment key={crumb.id}>
										{index > 0 && (
											<span
												aria-hidden="true"
												className="px-0.5 text-muted-foreground/60"
											>
												/
											</span>
										)}
										{isCurrent ? (
											<span
												aria-current="page"
												className="rounded-md bg-nav-active px-2 py-1 font-semibold whitespace-nowrap text-foreground"
											>
												{crumb.name}
											</span>
										) : (
											<Link
												to={directoryPath(crumb.id)}
												className="rounded-md px-2 py-1 whitespace-nowrap text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
											>
												{crumb.name}
											</Link>
										)}
									</Fragment>
								);
							})}
						</nav>
						<div className="flex flex-col gap-2 sm:flex-row">
							<SearchInputGroup
								className="min-w-0 sm:flex-1"
								aria-label={t("library.search")}
								placeholder={t("library.search")}
								maxLength={200}
								value={search}
								onChange={(event) => setSearch(event.target.value)}
							/>
							<div className="sm:w-60 sm:shrink-0">
								<NativeSelect
									aria-label={t("library.sort")}
									value={sort}
									onChange={(event) => setSort(event.target.value)}
								>
									{[
										"default",
										"name-desc",
										"size-asc",
										"size-desc",
										"modified-asc",
										"modified-desc",
									].map((option) => (
										<NativeSelectOption key={option} value={option}>
											{t(`library.sortOptions.${option}`)}
										</NativeSelectOption>
									))}
								</NativeSelect>
							</div>
						</div>
					</div>
					<div>
						{term && searchQuery.isError && (
							<p role="alert" className="mb-3 text-sm">
								{t("library.searchFailed")}{" "}
								<button
									type="button"
									className="touch-control rounded-sm underline focus-visible:outline-2 focus-visible:outline-ring"
									onClick={() => void searchQuery.refetch()}
								>
									{t("actions.retry")}
								</button>
							</p>
						)}
						{searching ? (
							<p role="status">{t("library.searching")}</p>
						) : !term && listing.children.length === 0 ? (
							<EmptyState
								embedded
								icon={<Folder size={24} />}
								title={t("library.emptyDirectory")}
							/>
						) : children.length === 0 &&
							term &&
							searchQuery.isError ? null : children.length === 0 ? (
							<EmptyState
								embedded
								icon={<Folder size={24} />}
								title={t("library.noSearchResults")}
							/>
						) : (
							<ul className="divide-y">
								{children.map((entry) => {
									const canManageDirectory =
										entry.kind === "directory" &&
										!(
											listing.directory.id === "root" &&
											entry.parentId === "root" &&
											(scan.library?.roots?.length ?? 0) > 1
										);
									return (
										<RowMenuTarget
											key={entry.id}
											enabled={
												canManageDirectory ||
												(entry.kind === "file" && Boolean(renderFileActions))
											}
											id={`file-${entry.id}`}
											ref={
												hash === `#${encodeURIComponent(`file-${entry.id}`)}`
													? focusedRow
													: undefined
											}
											tabIndex={-1}
											className="grid scroll-mt-4 grid-cols-[minmax(0,1fr)_auto] items-center py-2 first:pt-0 last:pb-0 target:rounded-md target:bg-accent target:ring-2 target:ring-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
										>
											<Tooltip content={entry.name}>
												<Link
													aria-label={entry.name}
													className="grid min-w-0 grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-xl px-2 py-2.5 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
													to={
														entry.kind === "directory"
															? directoryPath(entry.id)
															: filePath(entry.id, entry.parentId)
													}
												>
													<span className="icon-well" aria-hidden="true">
														{entry.kind === "directory" ? (
															<Folder size={16} />
														) : (
															<FileVideo size={16} />
														)}
													</span>
													<span className="min-w-0">
														<span className="block truncate list-primary">
															{entry.name}
														</span>
														{Boolean(paths.get(entry.id)?.length) && (
															<span className="block truncate text-xs text-muted-foreground">
																{paths.get(entry.id)?.join(" / ")}
															</span>
														)}
													</span>
													{entry.kind === "file" ? (
														<span className="text-xs tabular-nums text-muted-foreground">
															{formatFileSize(entry.sizeBytes, i18n.language)}
														</span>
													) : (
														<ChevronRight
															size={16}
															aria-hidden="true"
															className="text-muted-foreground"
														/>
													)}
												</Link>
											</Tooltip>
											{canManageDirectory && (
												<ResourceOperationMenu
													onSelect={(action) => setOperation({ entry, action })}
												/>
											)}
											{entry.kind === "file" && (
												<div className="flex items-center justify-end gap-1.5 pl-2">
													{renderFileActions?.({
														fileId: entry.id,
														fileName: entry.name,
														...(entry.sourceVersion
															? { sourceVersion: entry.sourceVersion }
															: {}),
														managementMenu: (
															<ResourceOperationItems
																onSelect={(action) =>
																	setOperation({ entry, action })
																}
															/>
														),
														summary: summaries.data?.files.find(
															(file) => file.fileId === entry.id,
														),
													})}
													<Link
														className={buttonStyles(
															"secondary",
															"h-8 shrink-0 px-2.5 sm:px-3",
															"sm",
														)}
														to={filePath(entry.id, entry.parentId)}
													>
														<Play className="fill-current" aria-hidden="true" />
														<span className="sr-only sm:not-sr-only">
															{t("anime.play")}
														</span>
													</Link>
												</div>
											)}
										</RowMenuTarget>
									);
								})}
							</ul>
						)}
					</div>
				</div>
			)}
		</section>
	);
}
