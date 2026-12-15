import { type ActionFunctionArgs, redirect } from "react-router";
import { libraryQuery } from "../../features/resources/public.js";
import { saveSettings, settingsQuery } from "../../features/settings/public.js";
import { isRequestCancelled } from "../../shared/api/client.js";
import {
	executeMutation,
	getQueryClient,
} from "../../shared/api/query-client.js";
import { toast } from "../../shared/components/ui/toast.js";
import i18n from "../../shared/i18n.js";
import { getErrorTranslationKey } from "../../shared/lib/error-translation.js";

export async function settingsAction({ request }: ActionFunctionArgs) {
	toast.close("settings-save");
	const form = await request.formData();
	const paths = form.get("resourceRoots");
	if (typeof paths !== "string")
		return { error: "errors.resourcePathRequired" };
	const resourceRoots = paths
		.split(/\r?\n/)
		.map((path) => path.trim())
		.filter(Boolean);
	if (
		resourceRoots.length > 64 ||
		new Set(resourceRoots).size !== resourceRoots.length
	)
		return { error: "errors.resourcePathsInvalid" };
	try {
		const saved = await executeMutation(() =>
			saveSettings({ resourceRoots }, { signal: request.signal }),
		);
		const client = getQueryClient();
		const settingsKey = settingsQuery().queryKey;
		await client.cancelQueries({ queryKey: settingsKey });
		await client.cancelQueries({
			predicate: (query) =>
				[
					"library",
					"directory",
					"file",
					"anime-detail",
					"anime-status",
					"anime-library",
					"anime-schedule",
					"catalog",
					"preparations",
					"playback-selection",
					"history",
				].includes(String(query.queryKey[0])),
		});
		await client.invalidateQueries({
			refetchType: "none",
			predicate: (query) =>
				[
					"library",
					"directory",
					"file",
					"anime-detail",
					"anime-status",
					"anime-library",
					"anime-schedule",
					"catalog",
					"preparations",
					"playback-selection",
					"history",
				].includes(String(query.queryKey[0])),
		});
		client.setQueryData(settingsKey, saved);
		void client.invalidateQueries({ queryKey: libraryQuery().queryKey });
		toast.add({
			type: "success",
			title: i18n.t("settingsPage.saved"),
			id: "settings-save",
		});
		return redirect("/directories/root");
	} catch (error) {
		if (request.signal.aborted || isRequestCancelled(error)) throw error;
		const key = getErrorTranslationKey(error) ?? "errors.saveSettings";
		if (key === "errors.api.CONFIG_INVALID") return { error: key };
		toast.add({
			type: "error",
			priority: "high",
			title: i18n.t(key),
			id: "settings-save",
		});
		return { error: null };
	}
}
