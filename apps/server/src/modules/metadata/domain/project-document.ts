import type { MetadataSnapshot } from "./model.js";
import type { WorkDetails } from "./source-model.js";

export type ArtworkEvidence = Partial<Record<"cover" | "banner", WorkDetails>>;

interface PeerSnapshotProof {
	peer: WorkDetails["reference"];
	snapshotId: string;
}

export interface CollaborationEvidence {
	capability: string;
	verificationVersion?: string;
	originSnapshotId: string;
	peers: PeerSnapshotProof[];
}

// LEGACY_COMPAT(metadata-name-evidence): Older cached project snapshots stored a single nameEvidence object before multi-source collaboration evidences.
export interface LegacyNameEvidence {
	verificationVersion?: string;
	originSnapshotId: string;
	peerSnapshotId: string;
	peer: WorkDetails["reference"];
}

export interface ProjectDocument {
	/** Durable proofs apply only while origin and participating peer snapshots remain unchanged. */
	evidences?: CollaborationEvidence[];
	// LEGACY_COMPAT(metadata-name-evidence): Read-only fallback for pre-refactor cache.sqlite project snapshots.
	nameEvidence?: LegacyNameEvidence;
	project: MetadataSnapshot;
	sourceIds: string[];
	artwork: ArtworkEvidence;
}

/** Normalize current and legacy snapshot proofs into collaboration evidences. */
export function readDocumentEvidences(
	document:
		| Pick<ProjectDocument, "evidences" | "nameEvidence">
		| null
		| undefined,
): CollaborationEvidence[] {
	if (!document) return [];
	if (document.evidences?.length) return document.evidences;
	// LEGACY_COMPAT(metadata-name-evidence): Normalize pre-refactor single-peer nameEvidence into CollaborationEvidence.
	const legacy = document.nameEvidence;
	if (!legacy) return [];
	return [
		{
			capability: "titles",
			...(legacy.verificationVersion !== undefined
				? { verificationVersion: legacy.verificationVersion }
				: {}),
			originSnapshotId: legacy.originSnapshotId,
			peers: [{ peer: legacy.peer, snapshotId: legacy.peerSnapshotId }],
		},
	];
}
