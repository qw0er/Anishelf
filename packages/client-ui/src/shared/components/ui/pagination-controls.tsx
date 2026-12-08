import { type FormEvent, useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "./button.js";
import { Input } from "./input.js";
import { Pagination, PaginationContent, PaginationItem } from "./pagination.js";

export function calculateTotalPages(
	total: number | undefined,
	perPage: number,
): number | undefined {
	if (
		total === undefined ||
		!Number.isFinite(total) ||
		total < 0 ||
		!Number.isFinite(perPage) ||
		perPage < 1
	) {
		return undefined;
	}
	return Math.max(1, Math.ceil(total / perPage));
}

export function PaginationControls({
	page,
	totalPages,
	fetching,
	hasNextPage,
	onPage,
	label,
}: {
	page: number;
	totalPages?: number | undefined;
	fetching: boolean;
	hasNextPage: boolean;
	onPage(page: number): void;
	label: string;
}) {
	const { t } = useTranslation();
	const jumpInputId = useId();
	const knownTotalPages =
		totalPages !== undefined && Number.isFinite(totalPages) && totalPages >= 1
			? Math.floor(totalPages)
			: undefined;
	const canJump =
		knownTotalPages !== undefined && (knownTotalPages > 1 || page > 1);
	const [draft, setDraft] = useState(String(page));

	useEffect(() => {
		setDraft(String(page));
	}, [page]);

	function handleJumpSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (fetching || knownTotalPages === undefined) return;
		const trimmed = draft.trim();
		if (!/^-?\d+$/.test(trimmed)) {
			setDraft(String(page));
			return;
		}
		const target = Math.min(knownTotalPages, Math.max(1, Number(trimmed)));
		setDraft(String(target));
		if (target !== page) {
			console.debug("[Pagination] Jumping to page.", {
				from: page,
				to: target,
				totalPages: knownTotalPages,
			});
			onPage(target);
		}
	}

	return (
		<Pagination className="justify-start" aria-label={label}>
			<PaginationContent className="flex-wrap gap-2">
				<PaginationItem>
					<Button
						variant="outline"
						disabled={page <= 1 || fetching}
						onClick={() => onPage(page - 1)}
					>
						{t("pagination.previous")}
					</Button>
				</PaginationItem>
				<PaginationItem aria-live="polite" className="text-sm tabular-nums">
					{knownTotalPages !== undefined
						? t("pagination.pageOf", { page, totalPages: knownTotalPages })
						: t("pagination.page", { page })}
				</PaginationItem>
				<PaginationItem>
					<Button
						variant="outline"
						disabled={!hasNextPage || fetching}
						onClick={() => onPage(page + 1)}
					>
						{t("pagination.next")}
					</Button>
				</PaginationItem>
				{canJump && (
					<PaginationItem>
						<form
							className="flex items-center gap-1.5"
							noValidate
							onSubmit={handleJumpSubmit}
						>
							<Input
								id={jumpInputId}
								type="number"
								inputMode="numeric"
								min={1}
								max={knownTotalPages}
								step={1}
								className="w-20 text-center tabular-nums"
								aria-label={t("pagination.jumpLabel")}
								value={draft}
								disabled={fetching}
								onChange={(event) => setDraft(event.target.value)}
							/>
							<Button type="submit" variant="outline" disabled={fetching}>
								{t("pagination.jumpAction")}
							</Button>
						</form>
					</PaginationItem>
				)}
			</PaginationContent>
		</Pagination>
	);
}
