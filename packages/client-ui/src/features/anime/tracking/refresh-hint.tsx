import { useTranslation } from "react-i18next";
import { Timestamp } from "../../../shared/components/timestamp.js";
export function TrackingRefreshHint({
	snapshot,
	refreshing,
}: {
	snapshot: { fetchedAt: number | null; stale: boolean } | undefined;
	refreshing: boolean;
}) {
	const { t } = useTranslation();
	return (
		<span className="grid gap-1">
			<span>
				{t(refreshing ? "trackingList.refreshing" : "trackingList.refresh")}
			</span>
			{snapshot?.fetchedAt != null && (
				<Timestamp
					time={snapshot.fetchedAt}
					label={(time) => t("trackingList.updatedAt", { time })}
				/>
			)}
			{snapshot?.stale && snapshot.fetchedAt !== null && (
				<span>{t("trackingList.stale")}</span>
			)}
		</span>
	);
}
