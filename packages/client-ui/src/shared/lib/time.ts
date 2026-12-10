import { isSameDay, subDays } from "date-fns";
import i18n from "../i18n.js";

export type DayBucket = "today" | "yesterday" | "earlier";

export interface FuzzyDate {
	year: number | null;
	month: number | null;
	day: number | null;
}

/** Format an epoch millisecond timestamp as a localized date and time string. */
export function formatDateTime(time: number, locale = i18n.language): string {
	return new Date(time).toLocaleString(locale);
}

/** Format an epoch millisecond timestamp as a localized date string. */
export function formatDate(
	time: number,
	locale = i18n.language,
	options?: Intl.DateTimeFormatOptions,
): string {
	return new Date(time).toLocaleDateString(locale, options);
}

/** Format an epoch millisecond timestamp as a localized time string. */
export function formatTime(
	time: number,
	locale = i18n.language,
	options?: Intl.DateTimeFormatOptions,
): string {
	return new Date(time).toLocaleTimeString(locale, options);
}

/** Format an epoch millisecond instant with an explicit IANA time zone label. */
export function formatAiringDateTime(
	time: number,
	locale = i18n.language,
	timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
): string {
	return `${new Intl.DateTimeFormat(locale, {
		dateStyle: "medium",
		timeStyle: "long",
		timeZone,
	}).format(time)} · ${timeZone}`;
}

/** Return the short localized time zone name (e.g. "CST", "JST") for an instant. */
export function getShortTimeZoneName(
	time: number,
	locale = i18n.language,
): string | undefined {
	return new Intl.DateTimeFormat(locale, { timeZoneName: "short" })
		.formatToParts(time)
		.find((part) => part.type === "timeZoneName")?.value;
}

/** Format an epoch millisecond timestamp as an ISO 8601 string for HTML `<time dateTime>`. */
export function toIsoDateTime(time: number): string {
	return new Date(time).toISOString();
}

/** Format a partial calendar date (year/month/day) as YYYY-MM-DD without timezone parsing. */
export function formatFuzzyDate(
	date: FuzzyDate | null | undefined,
): string | null {
	if (!date?.year) return null;
	return [
		date.year,
		date.month?.toString().padStart(2, "0"),
		date.day?.toString().padStart(2, "0"),
	]
		.filter((value) => value !== null && value !== undefined)
		.join("-");
}

/** Bucket an epoch millisecond timestamp into today, yesterday, or earlier using calendar days. */
export function getDayBucket(
	time: number | null,
	referenceDate: Date = new Date(),
): DayBucket {
	if (time === null) return "earlier";
	const date = new Date(time);
	if (isSameDay(date, referenceDate)) return "today";
	if (isSameDay(date, subDays(referenceDate, 1))) return "yesterday";
	return "earlier";
}
