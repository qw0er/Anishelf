import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import {
	LoadFailure,
	queryLoadFailure,
} from "../../../shared/components/load-failure.js";
import { Button } from "../../../shared/components/ui/button.js";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "../../../shared/components/ui/dialog.js";
import {
	Field,
	FieldDescription,
	FieldLabel,
} from "../../../shared/components/ui/field.js";
import { Input } from "../../../shared/components/ui/input.js";
import { Spinner } from "../../../shared/components/ui/spinner.js";
import { toast } from "../../../shared/components/ui/toast.js";
import { metadataSearchQuery } from "../metadata/public.js";
import { invalidateAnimeQueries } from "../shared/query-keys.js";
import {
	removeTrackingBinding,
	saveTrackingBinding,
	trackingBindingQuery,
} from "./queries.js";

export function TrackingBindingDialog({
	open,
	onOpenChange,
	sourceKey,
	providerName,
	targetProvider,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	sourceKey: string;
	providerName: string;
	targetProvider: string;
}) {
	const { t } = useTranslation();
	const inspection = useQuery({
		...trackingBindingQuery(sourceKey),
		enabled: open,
	});
	const failure = !inspection.data && queryLoadFailure(inspection);

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-lg">
				<DialogHeader>
					<DialogTitle>
						{t("trackingBinding.title", { provider: providerName })}
					</DialogTitle>
				</DialogHeader>
				{failure ? (
					<LoadFailure message={t("errors.requestFailed")} {...failure} />
				) : inspection.isPending || !inspection.data ? (
					<div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
						<Spinner />
						<span>{t("anime.loading")}</span>
					</div>
				) : (
					<BindingForm
						key={`${sourceKey}:${inspection.data.binding.mode}:${inspection.data.binding.targetMediaId ?? ""}:${inspection.data.binding.episodeOffset}`}
						sourceKey={sourceKey}
						providerName={providerName}
						targetProvider={targetProvider}
						initialTarget={inspection.data.binding.targetMediaId ?? ""}
						initialOffset={inspection.data.binding.episodeOffset}
						binding={inspection.data.binding}
						recommendations={inspection.data.recommendations}
						onDone={() => onOpenChange(false)}
					/>
				)}
			</DialogContent>
		</Dialog>
	);
}

function BindingForm({
	sourceKey,
	providerName,
	targetProvider,
	initialTarget,
	initialOffset,
	binding,
	recommendations,
	onDone,
}: {
	sourceKey: string;
	providerName: string;
	targetProvider: string;
	initialTarget: string;
	initialOffset: number;
	binding: {
		mode: "same-provider" | "manual" | "automatic" | "unmapped";
		targetMediaId: string | null;
		targetTitle: string | null;
	};
	recommendations: readonly {
		mediaId: string;
		id: string;
		title: string | null;
		year: number | null;
		format: string | null;
		episodeCount: number | null;
		episodeOffset: number;
		datasets: readonly string[];
	}[];
	onDone: () => void;
}) {
	const { t } = useTranslation();
	const client = useQueryClient();
	const targetInputId = useId();
	const offsetInputId = useId();
	const searchInputId = useId();
	const [target, setTarget] = useState(initialTarget);
	const [episodeOffset, setEpisodeOffset] = useState(String(initialOffset));
	const [searchTerm, setSearchTerm] = useState("");
	const [submittedQuery, setSubmittedQuery] = useState("");

	const search = useQuery({
		...metadataSearchQuery(submittedQuery, 1, targetProvider),
		enabled: submittedQuery.length > 0,
	});

	const invalidate = async () => {
		await client.invalidateQueries({
			queryKey: ["tracking", "binding", sourceKey],
		});
		await Promise.all([
			invalidateAnimeQueries(client, "viewing", sourceKey),
			client.invalidateQueries({ queryKey: ["tracking", "target"] }),
		]);
	};

	const save = useMutation({
		mutationFn: async () => {
			const parsedOffset = Number(episodeOffset.trim() || "0");
			return saveTrackingBinding(sourceKey, {
				target: target.trim(),
				episodeOffset: Number.isSafeInteger(parsedOffset) ? parsedOffset : 0,
			});
		},
		onSuccess: async () => {
			await invalidate();
			toast.add({
				id: `tracking-binding-save:${sourceKey}`,
				type: "success",
				title: t("trackingBinding.saved"),
			});
			onDone();
		},
		onError: () => {
			toast.add({
				id: `tracking-binding-save:${sourceKey}`,
				type: "error",
				title: t("errors.requestFailed"),
			});
		},
	});

	const remove = useMutation({
		mutationFn: () => removeTrackingBinding(sourceKey),
		onSuccess: async () => {
			await invalidate();
			toast.add({
				id: `tracking-binding-remove:${sourceKey}`,
				type: "success",
				title: t("trackingBinding.removed"),
			});
			onDone();
		},
		onError: () => {
			toast.add({
				id: `tracking-binding-remove:${sourceKey}`,
				type: "error",
				title: t("errors.requestFailed"),
			});
		},
	});

	const busy = save.isPending || remove.isPending;
	const parsedOffset = Number(episodeOffset.trim() || "0");
	const offsetValid =
		Number.isSafeInteger(parsedOffset) &&
		parsedOffset >= -5000 &&
		parsedOffset <= 5000;
	const targetDisplay =
		binding.targetTitle ?? binding.targetMediaId ?? targetProvider;

	return (
		<div className="space-y-4">
			<p className="text-sm text-muted-foreground">
				{binding.mode === "manual"
					? t("trackingBinding.currentManual", { target: targetDisplay })
					: binding.mode === "automatic"
						? t("trackingBinding.currentAutomatic", { target: targetDisplay })
						: t("trackingBinding.currentUnmapped", { provider: providerName })}
			</p>

			{recommendations.length > 0 && (
				<div className="space-y-2">
					<p className="text-xs font-medium text-muted-foreground">
						{t("trackingBinding.recommendations")}
					</p>
					<ul className="space-y-1.5">
						{recommendations.map((item) => (
							<li key={item.mediaId}>
								<Button
									type="button"
									variant="outline"
									size="sm"
									className="h-auto w-full justify-between px-3 py-2 text-left"
									disabled={busy}
									onClick={() => {
										setTarget(item.mediaId);
										setEpisodeOffset(String(item.episodeOffset));
									}}
								>
									<span className="min-w-0 truncate font-medium">
										{item.title ?? `${providerName} #${item.id}`}
									</span>
									<span className="shrink-0 text-xs text-muted-foreground">
										{[
											item.year,
											item.format,
											item.episodeOffset !== 0
												? `+${item.episodeOffset}`
												: null,
										]
											.filter(Boolean)
											.join(" · ")}
									</span>
								</Button>
							</li>
						))}
					</ul>
				</div>
			)}

			<form
				className="space-y-2"
				onSubmit={(event) => {
					event.preventDefault();
					const trimmed = searchTerm.trim();
					if (trimmed) setSubmittedQuery(trimmed);
				}}
			>
				<label htmlFor={searchInputId} className="text-sm font-medium">
					{t("trackingBinding.searchLabel", { provider: providerName })}
				</label>
				<div className="flex gap-2">
					<Input
						id={searchInputId}
						value={searchTerm}
						placeholder={t("trackingBinding.searchPlaceholder", {
							provider: providerName,
						})}
						disabled={busy}
						onChange={(event) => setSearchTerm(event.target.value)}
					/>
					<Button
						type="submit"
						variant="outline"
						disabled={busy || !searchTerm.trim() || search.isFetching}
					>
						<Search className="size-4" aria-hidden="true" />
						{t("trackingBinding.searchAction")}
					</Button>
				</div>
				{search.data && search.data.data.items.length > 0 && (
					<ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg border p-1.5">
						{search.data.data.items.slice(0, 8).map((item) => {
							const workId = item.reference.id;
							const displayTitle =
								item.displayTitle ?? item.titles[0]?.value ?? item.reference.id;
							return (
								<li key={workId}>
									<Button
										type="button"
										variant="ghost"
										size="sm"
										className="h-auto w-full justify-between px-2.5 py-1.5 text-left"
										disabled={busy}
										onClick={() => setTarget(workId)}
									>
										<span className="min-w-0 truncate">{displayTitle}</span>
										<span className="shrink-0 text-xs text-muted-foreground">
											{[item.year, item.format].filter(Boolean).join(" · ")}
										</span>
									</Button>
								</li>
							);
						})}
					</ul>
				)}
			</form>

			<form
				className="space-y-3"
				onSubmit={(event) => {
					event.preventDefault();
					if (!busy && target.trim() && offsetValid) save.mutate();
				}}
			>
				<Field>
					<FieldLabel htmlFor={targetInputId}>
						{t("trackingBinding.targetLabel")}
					</FieldLabel>
					<Input
						id={targetInputId}
						value={target}
						placeholder={t("trackingBinding.targetPlaceholder", {
							provider: providerName,
						})}
						disabled={busy}
						onChange={(event) => setTarget(event.target.value)}
						required
					/>
				</Field>
				<Field>
					<FieldLabel htmlFor={offsetInputId}>
						{t("trackingBinding.offsetLabel")}
					</FieldLabel>
					<Input
						id={offsetInputId}
						type="number"
						min={-5000}
						max={5000}
						step={1}
						value={episodeOffset}
						disabled={busy}
						onChange={(event) => setEpisodeOffset(event.target.value)}
					/>
					<FieldDescription>
						{t("trackingBinding.offsetHelp", {
							provider: providerName,
						})}
					</FieldDescription>
				</Field>
				<DialogFooter className="gap-2">
					{binding.mode === "manual" && (
						<Button
							type="button"
							variant="ghost"
							className="text-destructive hover:bg-destructive-soft hover:text-destructive sm:mr-auto"
							disabled={busy}
							onClick={() => remove.mutate()}
						>
							{t("trackingBinding.remove")}
						</Button>
					)}
					<Button
						type="submit"
						disabled={busy || !target.trim() || !offsetValid}
					>
						{t("trackingBinding.save")}
					</Button>
				</DialogFooter>
			</form>
		</div>
	);
}
