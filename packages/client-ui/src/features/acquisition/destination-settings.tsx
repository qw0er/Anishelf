import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Save } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { boundedSignal } from "../../shared/api/queries.js";
import { ActionButton } from "../../shared/components/ui/action-button.js";
import { Button } from "../../shared/components/ui/button.js";
import { Field } from "../../shared/components/ui/field.js";
import { FieldHelp } from "../../shared/components/ui/field-help.js";
import { Input } from "../../shared/components/ui/input.js";
import { LoadingState } from "../../shared/components/ui/loading-state.js";
import {
	NativeSelect,
	NativeSelectOption,
} from "../../shared/components/ui/native-select.js";
import { toast } from "../../shared/components/ui/toast.js";
import { useRefreshError } from "../../shared/hooks/use-refresh-error.js";
import {
	downloadKeys,
	getDownloadSettings,
	saveDownloadDestination,
	validateDownloadDestination,
} from "./downloads-api.js";
export function DownloadDestinationSettings() {
	const { t } = useTranslation();
	const id = useId(),
		client = useQueryClient();
	const query = useQuery({
		queryKey: [...downloadKeys, "settings"],
		queryFn: ({ signal }) =>
			getDownloadSettings({ signal: boundedSignal(signal) }),
	});
	useRefreshError(
		"download-destination",
		query.data ? query.error : null,
		query.errorUpdatedAt,
		() => void query.refetch(),
	);
	const [root, setRoot] = useState<string | null>(null),
		[path, setPath] = useState<string | null>(null);
	const destination = query.data?.destination;
	const changed = root !== null || path !== null;
	const action = useMutation({
		mutationFn: async (kind: "save" | "validate") => {
			if (kind === "validate") {
				if (!destination) throw new Error("Save a destination first.");
				return validateDownloadDestination(destination.revision);
			}
			return saveDownloadDestination({
				revision: destination?.revision ?? null,
				scopeId:
					root ?? destination?.scopeId ?? query.data?.roots[0]?.scopeId ?? "",
				path: path ?? destination?.path ?? "/data/media",
			});
		},
		onSuccess: (_, kind) => {
			setRoot(null);
			setPath(null);
			void client.invalidateQueries({ queryKey: downloadKeys });
			console.info(
				kind === "save"
					? "[Settings] Download destination saved."
					: "[Settings] Download destination validated.",
			);
			toast.add({
				id: "download-destination-save",
				title:
					kind === "save"
						? t("acquisition.destination.saved")
						: t("acquisition.destination.validated"),
				type: "success",
			});
		},
		onError: (_, kind) => {
			console.warn(
				kind === "save"
					? "[Settings] Download destination save failed."
					: "[Settings] Download destination validation failed.",
			);
			void client.invalidateQueries({ queryKey: downloadKeys });
			toast.add({
				id: "download-destination-save",
				title: t("acquisition.destination.updateFailed"),
				type: "error",
			});
		},
	});
	if (query.isPending)
		return <LoadingState label={t("acquisition.destination.loading")} />;
	if (query.isError && !query.data)
		return (
			<p role="alert">
				{t("acquisition.destination.unavailable")}{" "}
				<Button variant="outline" onClick={() => void query.refetch()}>
					{t("actions.retry")}
				</Button>
			</p>
		);
	return (
		<form
			className="flex flex-col gap-4 border-t pt-4"
			onSubmit={(event) => {
				event.preventDefault();
				action.mutate("save");
			}}
		>
			<div className="flex items-center gap-1">
				<h3 className="text-sm font-medium">
					{t("acquisition.destination.title")}
				</h3>
				<FieldHelp
					label={`${t("acquisition.destination.title")} · ${t("actions.help")}`}
					help={t("acquisition.destination.help")}
				/>
			</div>
			<div className="grid gap-4 sm:grid-cols-2">
				<Field className="flex flex-col gap-2">
					<label className="field-label" htmlFor={`${id}-root`}>
						{t("acquisition.destination.resourceDirectory")}
					</label>
					<NativeSelect
						className="form-select"
						id={`${id}-root`}
						required
						disabled={action.isPending}
						value={
							root ??
							destination?.scopeId ??
							query.data?.roots[0]?.scopeId ??
							""
						}
						onChange={(event) => setRoot(event.target.value)}
					>
						{!query.data?.roots.length && (
							<NativeSelectOption value="">
								{t("acquisition.destination.addDirectoryFirst")}
							</NativeSelectOption>
						)}
						{query.data?.roots.map((item) => (
							<NativeSelectOption key={item.scopeId} value={item.scopeId}>
								{item.name}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</Field>
				<Field className="flex flex-col gap-2">
					<label className="field-label" htmlFor={`${id}-path`}>
						{t("acquisition.destination.completedPath")}
					</label>
					<Input
						id={`${id}-path`}
						required
						maxLength={2048}
						value={path ?? destination?.path ?? "/data/media"}
						onChange={(event) => setPath(event.target.value)}
						disabled={action.isPending}
					/>
				</Field>
			</div>

			{destination && (
				<p className="text-xs text-muted-foreground" role="status">
					{destination.validated
						? destination.visibilityVerified
							? t("acquisition.destination.visibilityVerified")
							: t("acquisition.destination.mappingConfigured")
						: t("acquisition.destination.validationRequired")}
				</p>
			)}
			<div className="action-row">
				<ActionButton
					icon={Save}
					variant={changed ? "default" : "outline"}
					label={t("acquisition.destination.save")}
					shortLabel={t("actions.save")}
					type="submit"
					disabled={action.isPending || !query.data?.roots.length}
					aria-busy={action.isPending && action.variables === "save"}
				/>
				{changed && (
					<Button
						type="button"
						variant="ghost"
						disabled={action.isPending}
						onClick={() => {
							setRoot(null);
							setPath(null);
						}}
					>
						{t("actions.cancel")}
					</Button>
				)}
				<ActionButton
					icon={Check}
					label={t("acquisition.destination.validate")}
					shortLabel={t("actions.validate")}
					type="button"
					variant="outline"
					disabled={action.isPending || !destination || changed}
					onClick={() => action.mutate("validate")}
					aria-busy={action.isPending && action.variables === "validate"}
				/>
			</div>
		</form>
	);
}
