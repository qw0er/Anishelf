export interface AcceptedAcquisitionTarget {
	workKey: string;
	reference: { id: string };
	episode: number;
	/** Exact regular episodes authorized together for an indivisible video. */
	fileEpisodes?: readonly number[];
	snapshotId: string;
}
export interface AcquisitionProvenance {
	intentId: string;
	candidateId: string;
	title: string;
	hash: string;
	transfer: string | null;
	target: AcceptedAcquisitionTarget;
	warnings: string[];
}
export interface AcquisitionReview {
	id: string;
	/** Changes with the Catalog decision or its committed episode links. */
	decisionKey: string;
	disposition: "available" | "pending" | "protected" | "rejected";
}
export interface AcquisitionCommitGuard {
	verify(): Promise<void>;
	assertCurrent(): void;
}
