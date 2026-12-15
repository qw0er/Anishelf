import type { AcquisitionTarget } from "../../../identification/public.js";
import {
	coverageChoices,
	selectWithCoverage,
} from "../../coverage-planning.js";
import type {
	ManifestPreviewCandidate,
	ManifestPreviewResult,
} from "../../manifest-preview.js";
import type { selectCandidates } from "../../release-selection.js";
import type { Candidate } from "../domain/model.js";
import type { SubscriptionsContext } from "./context.js";

export function shortlistPacks(
	context: SubscriptionsContext,
	publication: ManifestPreviewCandidate["publication"],
	target: AcquisitionTarget,
): ManifestPreviewCandidate[] {
	if (!context.options.manifestPreview || !publication.content) return [];
	return publication.snapshot.entries.flatMap((entry) => {
		if (!entry.download) return [];
		const assessment = context.options.anime.assessReleaseTitle(
			entry.title,
			target,
		);
		return assessment.inspectionCandidate && !assessment.eligible
			? [{ publication, entry }]
			: [];
	});
}

export async function previewCoverage(
	context: SubscriptionsContext,
	input: Pick<
		Parameters<typeof selectCandidates>[0],
		"subscription" | "target" | "downloadsUnknown"
	>,
	inspection: readonly ManifestPreviewCandidate[],
	acceptPartial?: (results: readonly ManifestPreviewResult[]) => boolean,
) {
	const { manifestPreview } = context.options;
	const { workKey, startEpisode } = input.subscription;
	if (!manifestPreview || !inspection.length || input.downloadsUnknown)
		return { supported: true, previews: [] };
	const supported = await manifestPreview.supportsSelection(context.signal);
	const previews = supported
		? await manifestPreview.preview({
				candidates: inspection,
				target: input.target,
				workKey,
				scope: { startEpisode },
				...(acceptPartial ? { acceptPartial } : {}),
				signal: context.signal,
			})
		: [];
	return { supported, previews };
}

export function evaluateCoverage(
	context: SubscriptionsContext,
	input: Parameters<typeof selectCandidates>[0],
	inspection: readonly ManifestPreviewCandidate[],
	{
		supported,
		previews,
	}: {
		supported: boolean;
		previews: readonly (
			| Awaited<ReturnType<typeof previewCoverage>>["previews"][number]
			| undefined
		)[];
	},
	requested?: ReadonlySet<number>,
) {
	const { workKey } = input.subscription;
	const candidates = selectWithCoverage(
		input,
		inspection,
		previews,
		(hash) => context.options.reusableSelection?.(workKey, hash) ?? false,
		requested,
	);
	const byEntry = new Map(
		candidates
			.filter((candidate) => !candidate.selection?.file)
			.map((candidate) => [candidate.entryId, candidate]),
	);
	const mapped = new Set(
		candidates
			.filter((candidate) => candidate.selection?.file)
			.map((candidate) => candidate.entryId),
	);
	for (const [offset, { entry }] of inspection.entries()) {
		const candidate = byEntry.get(entry.id);
		if (!candidate || mapped.has(entry.id)) continue;
		const preview = previews[offset];
		const reason =
			!supported || preview?.manifest?.indexSource === "metainfo"
				? "metadata_unsupported"
				: (preview?.code ??
					(preview ? "no_selectable_coverage" : "metadata_deferred"));
		candidate.reasons.push(reason);
		if (candidate.selection && reason !== "no_selectable_coverage")
			candidate.selection.coverageIncomplete = true;
	}
	return candidates.filter(
		(candidate) => candidate.selection?.file || !mapped.has(candidate.entryId),
	);
}

export async function inspectCoverage(
	context: SubscriptionsContext,
	input: Parameters<typeof selectCandidates>[0],
	inspection: readonly ManifestPreviewCandidate[],
) {
	const { target, subscription } = input;
	const count = target.work.episodeCount;
	const requested = new Set<number>();
	if (target.airing?.status === "FINISHED" && count !== null) {
		for (let episode = subscription.startEpisode; episode <= count; episode++) {
			if (
				!target.availableEpisodes.includes(episode) &&
				!input.reservedEpisodes?.has(episode)
			)
				requested.add(episode);
		}
	}
	const evidence = await previewCoverage(
		context,
		input,
		inspection,
		requested.size
			? (previews) => {
					const candidates = evaluateCoverage(
						context,
						{ ...input, recordLevelIndex: true },
						inspection,
						{ supported: true, previews },
						requested,
					);
					const choices = coverageChoices(
						candidates,
						target,
						subscription.startEpisode,
					);
					return (
						choices
							.flat()
							.filter(({ selection }) => selection?.levelIndex === 0).length ===
						requested.size
					);
				}
			: undefined,
	);
	return evaluateCoverage(context, input, inspection, evidence);
}

export function unresolvedPack(candidate: Candidate) {
	return candidate.selection?.coverageIncomplete === true;
}
