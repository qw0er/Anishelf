import { useMutation, useQueryClient } from "@tanstack/react-query";
import { downloadKeys, retryDownload } from "./downloads-api.js";

export function useDownloadRetry(
	workKey: string,
	{ onSuccess, onError }: { onSuccess?(): void; onError(): void },
) {
	const client = useQueryClient();
	return useMutation({
		mutationFn: ({
			item,
			kind,
		}: {
			item: { id: string; revision: string };
			kind: "import" | "acquisition";
		}) => retryDownload(item.id, item.revision, kind),
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: [...downloadKeys, workKey] });
			onSuccess?.();
		},
		onError,
	});
}
