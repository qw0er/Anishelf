import { useTranslation } from "react-i18next";
import type { SubscriptionView } from "../../../shared/api/contracts.js";
import { Timestamp } from "../../../shared/components/timestamp.js";
import { useMinuteClock } from "../../../shared/hooks/use-minute-clock.js";
import i18n from "../../../shared/i18n.js";

type Schedule = NonNullable<
	NonNullable<SubscriptionView["subscription"]>["schedule"]
>;
export function airingWaitLabel(schedule: Schedule | null | undefined) {
	return schedule &&
		["waiting_for_premiere", "waiting_for_episode", "release_delay"].includes(
			schedule.reason,
		)
		? i18n.t(
				schedule.metadataFresh
					? `acquisition.schedule.${schedule.reason}`
					: "acquisition.schedule.verificationPending",
				{
					episode: schedule.episode,
				},
			)
		: null;
}
export function SubscriptionSchedule({
	schedule,
}: {
	schedule: Schedule | null | undefined;
}) {
	const { t } = useTranslation();
	const now = useMinuteClock();
	if (!schedule) return null;
	const waiting = airingWaitLabel(schedule);
	return (
		<div className="space-y-1 text-sm text-muted-foreground">
			{waiting && <p>{waiting}</p>}
			{schedule.airingAt !== null && (
				<p>
					<Timestamp
						time={schedule.airingAt}
						mode="schedule"
						label={(time) => t("acquisition.schedule.airingAt", { time })}
					/>
				</p>
			)}
			<p>
				{schedule.nextCheckAt === null ? (
					t("acquisition.schedule.awaitingTime")
				) : schedule.nextCheckAt > now ? (
					<Timestamp
						time={schedule.nextCheckAt}
						mode="schedule"
						label={(time) => t("acquisition.schedule.nextCheck", { time })}
					/>
				) : (
					t("acquisition.schedule.checkDue")
				)}
			</p>
			{waiting && (
				<p>
					<Timestamp
						time={schedule.metadataCheckAt}
						mode="schedule"
						label={(time) => t("acquisition.schedule.metadataCheck", { time })}
					/>
				</p>
			)}
			{!schedule.metadataFresh && (
				<p>
					{t(
						schedule.reason === "fallback"
							? "acquisition.schedule.fallback"
							: "acquisition.schedule.verificationPending",
					)}
				</p>
			)}
		</div>
	);
}
