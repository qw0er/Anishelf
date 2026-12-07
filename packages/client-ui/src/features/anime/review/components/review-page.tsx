import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { useQueryScope } from "../../../../shared/api/queries.js";
import { PageHeader } from "../../../../shared/components/page-header.js";
import { reviewsQuery } from "../queries.js";
import { ReidentifyAllAction } from "./reidentify-all-action.js";
import { ReviewEditor } from "./review-editor.js";
import { ReviewGroupEditor } from "./review-group-editor.js";
import { ReviewList } from "./review-list.js";
export function ReviewPage() {
	const [params, setParams] = useSearchParams();
	const item = params.get("item");
	const group = params.get("group");
	const decision = ["pending", "confirmed", "rejected"].includes(
		params.get("decision") ?? "",
	)
		? (params.get("decision") ?? "pending")
		: "pending";
	const includeUnavailable =
		decision !== "pending" && params.get("includeUnavailable") === "1";
	const rawPage = params.get("page") ?? "1";
	const page = /^[1-9][0-9]{0,4}$/.test(rawPage) ? Number(rawPage) : 1;
	const rawGroupPage = params.get("groupPage") ?? "1";
	const groupPage = /^[1-9][0-9]{0,4}$/.test(rawGroupPage)
		? Number(rawGroupPage)
		: 1;
	const scope = useQueryScope();
	const { t } = useTranslation();
	const query = useQuery({
		...reviewsQuery(decision, page, scope, { includeUnavailable }),
		enabled: !item && !group,
	});
	const listParams = {
		decision,
		page: String(page),
		...(includeUnavailable ? { includeUnavailable: "1" } : {}),
	};
	const listUrl = `/review?${new URLSearchParams(listParams)}`;
	const groupParams = group
		? { ...listParams, group, groupPage: String(groupPage) }
		: null;
	const groupUrl = groupParams
		? `/review?${new URLSearchParams(groupParams)}`
		: null;
	return (
		<section className="stack-page">
			{!item && !group && (
				<PageHeader
					title={t("review.title")}
					description={t("review.hint")}
					actions={
						decision === "pending" ? (
							<ReidentifyAllAction
								disabled={
									!query.data ||
									(page === 1 &&
										query.data.items.length === 0 &&
										!query.data.groups?.length)
								}
							/>
						) : undefined
					}
				/>
			)}
			{item ? (
				<ReviewEditor
					key={`${item}:${scope}`}
					id={item}
					backUrl={groupUrl ?? listUrl}
				/>
			) : group && groupParams ? (
				<ReviewGroupEditor
					key={`${group}:${scope}`}
					id={group}
					page={groupPage}
					backUrl={listUrl}
					itemUrl={(id) =>
						`/review?${new URLSearchParams({ ...groupParams, item: id })}`
					}
					onPage={(value) =>
						setParams({ ...groupParams, groupPage: String(value) })
					}
				/>
			) : (
				<ReviewList
					decision={decision}
					includeUnavailable={includeUnavailable}
					page={page}
					query={query}
					onPage={(page) => setParams({ ...listParams, page: String(page) })}
					onIncludeUnavailable={(checked) => {
						console.debug("[Review] Changed unavailable resource visibility.", {
							decision,
							includeUnavailable: checked,
						});
						setParams({
							decision,
							...(checked ? { includeUnavailable: "1" } : {}),
						});
					}}
				/>
			)}
		</section>
	);
}
