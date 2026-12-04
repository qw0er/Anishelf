import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type {
	CatalogPreviewRequest,
	CatalogReviewGroupResponse,
} from "../../../../shared/api/contracts.js";
import {
	Button,
	buttonStyles,
} from "../../../../shared/components/ui/button.js";
import { Checkbox } from "../../../../shared/components/ui/checkbox.js";
import { FieldError } from "../../../../shared/components/ui/field.js";
import { Input } from "../../../../shared/components/ui/input.js";

interface FileMapping {
	selected?: boolean;
	number?: string;
}

export function GroupMappingForm({
	items,
	itemUrl,
	selectedWork,
	busy,
	previewPending,
	clearPreview,
	requestPreview,
}: {
	items: CatalogReviewGroupResponse["items"];
	itemUrl(id: string): string;
	selectedWork: {
		reference: CatalogPreviewRequest["reference"];
		format: string | null;
		episodeCount: number | null;
	} | null;
	busy: boolean;
	previewPending: boolean;
	clearPreview(): void;
	requestPreview(request: CatalogPreviewRequest): void;
}) {
	const { t } = useTranslation();
	const [edits, setEdits] = useState<Record<string, FileMapping>>({});
	const [offset, setOffset] = useState("0");
	const [submitted, setSubmitted] = useState(false);
	const shift = Number(offset);
	const maxEpisode = Math.min(selectedWork?.episodeCount ?? 10000, 10000);
	const rows = items.map((item) => {
		const selected = edits[item.id]?.selected ?? !item.duplicate;
		const number = edits[item.id]?.number ?? item.episode;
		const target = Number(number) + shift;
		const valid =
			/^\d+$/u.test(number) &&
			number.length <= 100 &&
			Number(number) >= 1 &&
			Number.isSafeInteger(target) &&
			target >= 1 &&
			target <= maxEpisode;
		return { item, selected, number, valid };
	});
	const selectedRows = rows.filter((row) => row.selected);
	const invalid =
		!Number.isSafeInteger(shift) ||
		Math.abs(shift) > 10000 ||
		selectedRows.some((row) => !row.valid);
	const movie = selectedWork?.format === "MOVIE";

	function edit(id: string, value: FileMapping) {
		setEdits((previous) => ({
			...previous,
			[id]: { ...previous[id], ...value },
		}));
		clearPreview();
	}

	return (
		<form
			className="surface-panel space-y-4"
			onSubmit={(event) => {
				event.preventDefault();
				setSubmitted(true);
				if (!selectedWork || movie || invalid || !selectedRows.length || busy)
					return;
				requestPreview({
					reference: selectedWork.reference,
					rows: selectedRows.map(({ item, number }) => ({
						reviewId: item.id,
						revision: item.revision,
						targets: [{ kind: "regular", number }],
						offset: shift,
						reason: t("review.group.reason"),
					})),
				});
			}}
		>
			<h2 className="section-title">{t("review.mapEpisodes")}</h2>
			<p className="text-sm text-muted-foreground">
				{t("review.group.evidence")}
			</p>
			<fieldset disabled={busy} className="min-w-0 space-y-3">
				<label
					htmlFor="group-episode-offset"
					className="block max-w-60 space-y-1.5 text-sm"
				>
					<span className="block">{t("review.offset")}</span>
					<Input
						id="group-episode-offset"
						type="number"
						min={-10000}
						max={10000}
						value={offset}
						onChange={(event) => {
							setOffset(event.target.value);
							clearPreview();
						}}
					/>
				</label>
				<ul className="divide-y border-y">
					{rows.map(({ item, selected, number, valid }) => (
						<li
							key={item.id}
							className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5"
						>
							<Checkbox
								id={`include-${item.id}`}
								checked={selected}
								onCheckedChange={(selected) => edit(item.id, { selected })}
							/>
							<div className="min-w-0 flex-1 basis-40">
								<label
									htmlFor={`include-${item.id}`}
									className="block text-sm font-medium wrap-anywhere"
								>
									{item.filename}
								</label>
								<p className="text-xs text-muted-foreground">
									{t("review.group.parsedEpisode", { number: item.episode })}
									{item.titleSource === "directory" &&
										` · ${t("review.group.directoryTitle")}`}
									{item.duplicate && ` · ${t("review.group.duplicate")}`}
								</p>
							</div>
							<Input
								className="w-24"
								type="number"
								step={1}
								value={number}
								aria-label={t("review.group.targetEpisode", {
									filename: item.filename,
								})}
								aria-invalid={
									submitted && selected && !valid ? true : undefined
								}
								onChange={(event) =>
									edit(item.id, { number: event.target.value })
								}
							/>
							<Link
								to={itemUrl(item.id)}
								className={buttonStyles("ghost", "shrink-0", "sm")}
								aria-label={t("review.group.inspectFile", {
									filename: item.filename,
								})}
							>
								{t("review.inspect")}
							</Link>
						</li>
					))}
				</ul>
				{movie && <FieldError>{t("review.group.episodicWork")}</FieldError>}
				{submitted && invalid && (
					<FieldError>{t("review.group.invalidMapping")}</FieldError>
				)}
				<div className="flex flex-wrap items-center gap-3">
					<Button
						type="submit"
						variant="secondary"
						disabled={!selectedWork || movie || !selectedRows.length || busy}
					>
						{t(previewPending ? "review.previewing" : "review.preview")}
					</Button>
					<p className="text-sm text-muted-foreground">
						{t("review.group.selectedCount", { count: selectedRows.length })}
					</p>
				</div>
			</fieldset>
		</form>
	);
}
