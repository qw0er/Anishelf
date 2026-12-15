/** Product-owned cumulative viewing states; adapters map external encodings. */
export const viewingStatuses = [
	"watching",
	"planned",
	"completed",
	"paused",
	"dropped",
	"rewatching",
] as const;
export type ViewingStatus = (typeof viewingStatuses)[number];

/** Shared membership policy; retain the original status for display and sync. */
export function isActiveViewing(status: string | null | undefined): boolean {
	return status === "watching" || status === "rewatching";
}
