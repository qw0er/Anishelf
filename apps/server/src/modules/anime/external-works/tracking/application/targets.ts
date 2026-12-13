import { workKey } from "@anishelf/contracts/references";
import {
	acceptsTrackingSource,
	trackingScopeId,
} from "@anishelf/contracts/tracking";
import type { TrackingStatus } from "../domain/model.js";
import type { TrackingTargetResolver } from "../ports.js";
import type { TrackingBindingsApi } from "../public.js";
/** Only exact provider identities establish a target; cross-provider mappings need evidence. */
export class ExactTrackingTargets implements TrackingTargetResolver {
	resolve(
		...[reference, episode, provider]: Parameters<
			TrackingTargetResolver["resolve"]
		>
	): ReturnType<TrackingTargetResolver["resolve"]> {
		if (!acceptsTrackingSource(provider, reference.provider))
			return { state: "unmapped" };
		if (
			!reference.id ||
			!Number.isSafeInteger(episode) ||
			episode < 1 ||
			episode > provider.capabilities.maximumProgress
		)
			return { state: "unsupported" };
		return { state: "resolved", mediaId: workKey(reference), episode };
	}
}

export async function resolveTrackingEpisode(
	status: TrackingStatus,
	reference:
		| Parameters<TrackingTargetResolver["resolve"]>[0]
		| null
		| undefined,
	episode: number,
	resolver: TrackingTargetResolver,
	bindings?: Pick<TrackingBindingsApi, "resolve">,
): Promise<
	ReturnType<TrackingTargetResolver["resolve"]> | { state: "unavailable" }
> {
	if (!reference) return { state: "unmapped" };
	const provider = status.provider;
	if (acceptsTrackingSource(provider, reference.provider))
		return resolver.resolve(reference, episode, provider);
	if (!bindings || !provider.capabilities.supportsBinding)
		return { state: "unsupported" };
	if (!trackingScopeId(status) || status.state !== "connected")
		return { state: "unavailable" };
	const binding = await bindings.resolve(workKey(reference), {
		targetProvider: provider.key,
	});
	if (!binding.targetMediaId) return { state: "unmapped" };
	const mapped = episode + binding.episodeOffset;
	if (
		!Number.isSafeInteger(mapped) ||
		mapped < 1 ||
		mapped > provider.capabilities.maximumProgress
	)
		return { state: "unsupported" };
	return { state: "resolved", mediaId: binding.targetMediaId, episode: mapped };
}
