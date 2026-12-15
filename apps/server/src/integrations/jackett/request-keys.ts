import { budgetKey } from "../../platform/network/request-keys.js";
export function jackettConnectionKey(base: string): string {
	return budgetKey("jackett", base);
}
export function jackettIndexerKey(base: string, indexer: string): string {
	return budgetKey("jackett-indexer", [base, indexer]);
}
