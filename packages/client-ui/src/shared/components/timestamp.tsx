import { useTranslation } from "react-i18next";
import { useMinuteClock } from "../hooks/use-minute-clock.js";
import {
	formatAiringDateTime,
	formatDateTime,
	formatRelativeTime,
	toIsoDateTime,
} from "../lib/time.js";

export function Timestamp({
	time,
	mode = "elapsed",
	label,
	className,
}: {
	time: number;
	mode?: "absolute" | "elapsed" | "countdown" | "schedule";
	label?: (value: string) => string;
	className?: string;
}) {
	const { i18n } = useTranslation();
	const now = useMinuteClock();
	const locale = i18n.language;
	const absolute =
		mode === "schedule"
			? formatAiringDateTime(time, locale)
			: formatDateTime(time, locale);
	const relative =
		mode === "absolute"
			? null
			: formatRelativeTime(
					time,
					now,
					mode === "elapsed" ? "elapsed" : "countdown",
					locale,
				);
	let value = relative ?? absolute;
	if (mode === "schedule" && relative) value = `${absolute} (${relative})`;
	return (
		<time className={className} dateTime={toIsoDateTime(time)} title={absolute}>
			{label ? label(value) : value}
		</time>
	);
}
