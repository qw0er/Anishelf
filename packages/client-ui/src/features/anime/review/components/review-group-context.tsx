import { useTranslation } from "react-i18next";
import type { CatalogReviewGroupResponse } from "../../../../shared/api/contracts.js";

export function ReviewGroupContext({
	group,
}: {
	group: CatalogReviewGroupResponse["group"];
}) {
	const { t } = useTranslation();
	return (
		<p className="text-sm wrap-anywhere text-muted-foreground">
			{[
				group.season && t("review.group.season", { number: group.season }),
				group.part && t("review.group.part", { number: group.part }),
				group.year,
				t("review.group.fileCount", { count: group.fileCount }),
				group.directory || t("review.group.root"),
			]
				.filter(Boolean)
				.join(" · ")}
		</p>
	);
}
