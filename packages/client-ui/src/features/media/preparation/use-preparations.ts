import { preparationConstraints } from "@anishelf/contracts/defaults";
import {
	keepPreviousData,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryScope } from "../../../shared/api/queries.js";
import { toast } from "../../../shared/components/ui/toast.js";
import { getErrorTranslationKey } from "../../../shared/lib/error-translation.js";
import { preparationInteractionDefaults } from "./defaults.js";
import { preparationKeys, tasksQuery } from "./queries.js";

export function usePreparations(fileId?: string, enabled = true) {
	const scope = useQueryScope();
	const client = useQueryClient();
	const [expanded, setExpanded] = useState<{
		scope: string;
		inactiveLimit: number;
	} | null>(null);
	const inactiveLimit = expanded?.scope === scope ? expanded.inactiveLimit : 0;
	const query = useQuery({
		...tasksQuery(scope, fileId, inactiveLimit),
		enabled,
		placeholderData: (previous, previousQuery) =>
			previousQuery?.queryKey[1] === scope &&
			previousQuery?.queryKey[3] === (fileId ?? null)
				? keepPreviousData(previous)
				: undefined,
	});
	return {
		tasks: enabled ? (query.data?.tasks ?? []) : [],
		loading: enabled && query.isPending,
		refreshing: enabled && query.isFetching,
		loadingMore: inactiveLimit > 0 && query.isFetching,
		hasMore: enabled && (query.data?.hasMore ?? false),
		loadMore: () =>
			setExpanded({
				scope,
				inactiveLimit: inactiveLimit + preparationConstraints.moreBatchSize,
			}),
		error: query.error,
		refresh: useCallback(() => {
			void client.invalidateQueries({
				queryKey: preparationKeys.tasks(scope, fileId),
			});
		}, [client, scope, fileId]),
	};
}

/** Abort client requests on departure; server jobs are cancelled only explicitly. */
export function usePreparationAction() {
	const { t } = useTranslation();
	const client = useQueryClient();
	const mutation = useMutation({
		mutationFn: (action: () => Promise<void>) => action(),
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: preparationKeys.preparations });
		},
	});
	const notificationId = `preparation-action:${useId()}`;
	const active = useRef<AbortController | null>(null);
	const mounted = useRef(true);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
			active.current?.abort();
			toast.close(notificationId);
		};
	}, [notificationId]);
	async function run(action: (signal: AbortSignal) => Promise<void>) {
		if (active.current) return;
		const controller = new AbortController();
		active.current = controller;
		toast.close(notificationId);
		try {
			await mutation.mutateAsync(() =>
				action(
					AbortSignal.any([
						controller.signal,
						AbortSignal.timeout(
							preparationInteractionDefaults.preparationRequestTimeoutMs,
						),
					]),
				),
			);
		} catch (cause) {
			if (!controller.signal.aborted && mounted.current) {
				const key = getErrorTranslationKey(cause);
				toast.add({
					id: notificationId,
					type: "error",
					priority: "high",
					title: t(
						key === "errors.api.PLAYBACK_CONFLICT"
							? "preparation.errors.PLAYBACK_CONFLICT"
							: (key ?? "errors.requestFailed"),
					),
				});
			}
		} finally {
			if (active.current === controller) active.current = null;
		}
	}
	return { busy: mutation.isPending, run };
}

export function useFilePreparations(fileId: string, enabled = true) {
	return usePreparations(fileId, enabled);
}
