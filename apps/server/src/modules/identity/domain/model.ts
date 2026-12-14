import type { ExternalWorkReference } from "@anishelf/contracts/references";
export interface WorkReference {
	id: string;
}
export interface MetadataTitle {
	/** Explicit source-provided role retained when a verified supplemental name is an alias. */
	searchKind?: "romaji" | "english";
	value: string;
	language: string | null;
	kind: "romaji" | "english" | "native" | "alias";
}

export interface WorkSummary {
	reference: ExternalWorkReference;
	titles: MetadataTitle[];
	year: number | null;
	format: string | null;
	episodeCount: number | null;
}
export interface WorkDetails extends WorkSummary {
	startDate: {
		year: number | null;
		month: number | null;
		day: number | null;
	} | null;
}
