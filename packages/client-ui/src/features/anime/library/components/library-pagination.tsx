import { useTranslation } from "react-i18next";
import { PaginationControls } from "../../../../shared/components/ui/pagination-controls.js";

export function LibraryPagination({
	page,
	totalPages,
	fetching,
	hasNextPage,
	onPage,
}: {
	page: number;
	totalPages?: number | undefined;
	fetching: boolean;
	hasNextPage: boolean;
	onPage(page: number): void;
}) {
	const { t } = useTranslation();
	return (
		<PaginationControls
			page={page}
			totalPages={totalPages}
			fetching={fetching}
			hasNextPage={hasNextPage}
			onPage={onPage}
			label={t("anime.pagination")}
		/>
	);
}
