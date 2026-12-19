import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { isRequestCancelled, request } from "../../../shared/api/client.js";
import type {
	TrackingAccountResponse,
	TrackingPreviewResponse,
} from "../../../shared/api/contracts.js";
import {
	ActionButton,
	ActionLink,
} from "../../../shared/components/ui/action-button.js";
import { Button } from "../../../shared/components/ui/button.js";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "../../../shared/components/ui/card.js";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "../../../shared/components/ui/dialog.js";
import { FieldHelp } from "../../../shared/components/ui/field-help.js";
import { Input } from "../../../shared/components/ui/input.js";
import {
	NativeSelect,
	NativeSelectOption,
} from "../../../shared/components/ui/native-select.js";
import { StatusBadge } from "../../../shared/components/ui/status-badge.js";
import { toast } from "../../../shared/components/ui/toast.js";
import { useRefreshError } from "../../../shared/hooks/use-refresh-error.js";
import {
	animeLibraryQueryKey,
	animeScheduleQueryKey,
} from "../shared/query-keys.js";
import { MalAuthorization } from "./mal-authorization.js";
import { clearTrackingOperationNotices } from "./operations.js";
import { accountQuery, selectTrackingBackend } from "./queries.js";

const accountKey = accountQuery().queryKey;
export function TrackingAccountSettings() {
	const { t } = useTranslation();
	const client = useQueryClient();
	const [selectedProviderKey, setSelectedProviderKey] = useState<string | null>(
		null,
	);
	const [credential, setCredential] = useState("");
	const oauthGrant = useRef("");
	const credentialInput = useRef<HTMLInputElement>(null);
	const [pendingSwitch, setPendingSwitch] = useState<{
		candidate: TrackingPreviewResponse;
		previousName: string;
	} | null>(null);
	const account = useQuery(accountQuery());
	useRefreshError(
		"tracking-account",
		account.data ? account.error : null,
		account.errorUpdatedAt,
		() => void account.refetch(),
	);
	const current = account.data;
	const providers = current?.providers ?? (current ? [current.provider] : []);
	const activeProviderKey =
		selectedProviderKey ?? current?.provider.key ?? providers[0]?.key ?? null;
	const selected =
		providers.find((provider) => provider.key === activeProviderKey) ??
		providers[0];
	const standaloneActive = current?.provider.authorization.kind === "none";
	const selectedStandalone = selected?.authorization.kind === "none";
	const savedCloudSelected = Boolean(
		standaloneActive &&
			selected &&
			selected.key === current?.savedCloudProviderKey,
	);
	const authorization = selected?.authorization;
	const [editingGeneration, setEditingGeneration] = useState<string | null>(
		null,
	);
	const connectedOAuth =
		authorization?.kind === "oauth2" &&
		current?.state === "connected" &&
		current.account &&
		current.provider.key === selected?.key;
	const editing = editingGeneration === current?.generation;
	const recommend = !selectedStandalone && !connectedOAuth;
	const showCredential =
		authorization?.kind === "credential" && !savedCloudSelected;
	const localName = t("trackingAccount.localName");
	const command = useMutation({
		onMutate: () => toast.close("tracking-account-command"),
		mutationFn: async (
			operation: "select" | "connect" | "confirm" | "disconnect" | "check",
		) => {
			let candidate = pendingSwitch?.candidate;
			if (operation === "connect") {
				if (!selected) return;
				const secret = oauthGrant.current || credential.trim();
				oauthGrant.current = "";
				candidate = await request<TrackingPreviewResponse>(
					"/api/tracking/account/preview",
					"POST",
					{},
					{
						credential: secret,
						...(current?.providers ? { providerKey: selected.key } : {}),
					},
				);
				if (!account.data || candidate.generation !== account.data.generation)
					throw new Error("Tracking connection changed during validation.");
				const previous = account.data.account;
				if (previous && previous.id !== candidate.account.id) {
					setCredential("");
					setPendingSwitch({ candidate, previousName: previous.name });
					return;
				}
			}
			let result: TrackingAccountResponse;
			if (operation === "select") {
				if (!current || !selected) return;
				result = await selectTrackingBackend(selected.key, current.generation);
				console.info("[Tracking] Tracking backend selected.", {
					provider: result.provider.key,
				});
			} else if (operation === "connect" || operation === "confirm") {
				if (!candidate) return;
				result = await request(
					"/api/tracking/account/confirm",
					"POST",
					{},
					{
						candidateId: candidate.candidateId,
						generation: candidate.generation,
					},
				);
				setCredential("");
				console.info("[Tracking] Account connection saved.");
			} else if (operation === "disconnect") {
				if (!account.data) return;
				result = await request(
					"/api/tracking/account",
					"DELETE",
					{},
					{ generation: account.data.generation },
				);
			} else result = await request("/api/tracking/account/check", "POST");
			await client.cancelQueries({ queryKey: ["tracking"] });
			await client.cancelQueries({ queryKey: animeScheduleQueryKey });
			await client.cancelQueries({ queryKey: animeLibraryQueryKey });
			await client.cancelQueries({ queryKey: ["anime-status"] });
			client.removeQueries({ queryKey: ["anime-status"] });
			client.removeQueries({ queryKey: animeScheduleQueryKey });
			client.removeQueries({ queryKey: animeLibraryQueryKey });
			client.removeQueries({
				queryKey: ["tracking"],
				predicate: (query) => query.queryKey[1] !== "account",
			});
			if (current && result.generation !== current.generation)
				clearTrackingOperationNotices(client, current.generation);
			client.setQueryData(accountKey, result);
			setPendingSwitch(null);
			if (operation === "select" || standaloneActive)
				void client.invalidateQueries({ queryKey: ["acquisition"] });
		},
		onError: (error, operation) => {
			if (isRequestCancelled(error)) return;
			console.warn("[Tracking] Account command failed.", { operation });
			toast.add({
				id: "tracking-account-command",
				type: "error",
				title: t("errors.requestFailed"),
			});
			void client.invalidateQueries({ queryKey: accountKey });
		},
	});
	const busy = command.isPending;
	return (
		<Card className="settings-section lg:grid">
			<CardHeader>
				<CardTitle>
					{selectedStandalone
						? localName
						: (selected?.name ?? t("trackingAccount.title"))}
				</CardTitle>
				<CardDescription>
					{t(
						selectedStandalone
							? "trackingAccount.localDescription"
							: "trackingAccount.description",
					)}
				</CardDescription>
				{current && (
					<div className="space-y-2 text-sm">
						{current.account && (
							<p>
								{t("trackingAccount.account", { name: current.account.name })}
								{selected &&
									current.provider.key !== selected.key &&
									` (${current.provider.name})`}
							</p>
						)}
						<div role="status" className="flex flex-wrap items-center gap-1">
							<StatusBadge>
								{t(
									standaloneActive
										? "trackingAccount.localActive"
										: `trackingAccount.states.${current.state}`,
								)}
							</StatusBadge>
							{current.account && (
								<FieldHelp
									label={t("trackingAccount.connectionStatusHelp")}
									help={t(
										`trackingAccount.connectivity.${current.connectivity}`,
									)}
								/>
							)}
							{current.connectivity === "unavailable" && (
								<span className="text-destructive">
									{t("trackingAccount.connectivity.unavailable")}
								</span>
							)}
						</div>
					</div>
				)}
			</CardHeader>
			<CardContent className="min-w-0 space-y-4">
				{account.isPending && (
					<p role="status" className="rounded-md border px-2 py-1">
						{t("trackingAccount.loading")}
					</p>
				)}
				{current && !selected && (
					<p role="status">{t("metadataSource.unsupported")}</p>
				)}
				{providers.length > 1 && selected && (
					<label
						htmlFor="tracking-service-provider"
						className="block space-y-2 text-sm font-medium"
					>
						{t("trackingAccount.service")}
						<NativeSelect
							id="tracking-service-provider"
							aria-label={t("trackingAccount.service")}
							aria-describedby={
								!recommend ? undefined : "tracking-service-recommendation"
							}
							value={selected.key}
							disabled={busy || pendingSwitch !== null}
							onChange={(event) => {
								setEditingGeneration(null);
								setSelectedProviderKey(event.target.value);
								setCredential("");
							}}
						>
							{providers.map((provider) => (
								<NativeSelectOption key={provider.key} value={provider.key}>
									{provider.authorization.kind === "none"
										? localName
										: provider.name}
								</NativeSelectOption>
							))}
						</NativeSelect>
						{recommend && (
							<p
								id="tracking-service-recommendation"
								className="text-sm font-normal text-muted-foreground"
							>
								{t("trackingAccount.serviceRecommendation")}
							</p>
						)}
					</label>
				)}
				{authorization?.kind === "oauth2" &&
					!savedCloudSelected &&
					(!connectedOAuth || editing) && (
						<MalAuthorization
							key={current?.generation}
							registration={authorization.url}
							busy={busy || pendingSwitch !== null}
							connect={(grant) => {
								oauthGrant.current = grant;
								command.mutate("connect");
							}}
						/>
					)}
				{selected && showCredential && (
					<form
						id="tracking-credential-form"
						className="space-y-3"
						onSubmit={(event) => {
							event.preventDefault();
							if (!busy && !pendingSwitch && credential.trim())
								command.mutate("connect");
						}}
					>
						<div className="flex items-center gap-1">
							<label
								htmlFor="tracking-credential"
								className="text-sm font-medium"
							>
								{authorization.personalToken
									? t("trackingAccount.personalToken")
									: authorization.label}
							</label>
							<FieldHelp
								label={t("trackingAccount.credentialHelpLabel")}
								help={t(
									authorization.personalToken
										? "trackingAccount.personalTokenInstructions"
										: "trackingAccount.instructions",
									{ provider: selected.name },
								)}
							/>
						</div>
						<Input
							id="tracking-credential"
							ref={credentialInput}
							name="tracking-credential"
							type="password"
							autoComplete="off"
							maxLength={8192}
							value={credential}
							onChange={(event) => setCredential(event.target.value)}
							disabled={busy}
							required
						/>
					</form>
				)}
				<fieldset
					aria-label={t("trackingAccount.actions")}
					className="action-row w-full"
				>
					{((selectedStandalone && !standaloneActive) ||
						savedCloudSelected) && (
						<ActionButton
							label={
								selectedStandalone
									? t("trackingAccount.useLocal")
									: t("trackingAccount.resumeCloud", {
											provider: selected?.name,
										})
							}
							onClick={() => command.mutate("select")}
							disabled={busy}
							aria-busy={busy && command.variables === "select"}
						/>
					)}
					{selected && showCredential && (
						<ActionButton
							variant={credential.trim() ? "default" : "secondary"}
							label={t("trackingAccount.connect", {
								provider: selected.name,
							})}
							type="submit"
							form="tracking-credential-form"
							disabled={busy || pendingSwitch !== null || !credential.trim()}
							aria-busy={busy && command.variables === "connect"}
						/>
					)}
					{current?.account && !selectedStandalone && (
						<ActionButton
							label={t("trackingAccount.check")}
							shortLabel={t("actions.test")}
							variant="outline"
							disabled={busy}
							onClick={() => command.mutate("check")}
							aria-busy={command.isPending && command.variables === "check"}
						/>
					)}
					{connectedOAuth && (
						<ActionButton
							variant="outline"
							disabled={busy || pendingSwitch !== null}
							aria-expanded={editing}
							label={
								editing
									? t("actions.cancel")
									: t("trackingAccount.malReauthorize")
							}
							onClick={() =>
								setEditingGeneration(editing ? null : current.generation)
							}
						/>
					)}
					{selected && showCredential && authorization.url && (
						<ActionLink
							icon={ExternalLink}
							label={t(
								authorization.personalToken
									? "trackingAccount.createToken"
									: "trackingAccount.authorize",
								{ provider: selected.name },
							)}
							href={authorization.url}
							target="_blank"
							rel="noreferrer"
						/>
					)}
					{account.error && !current && (
						<ActionButton
							label={t("trackingAccount.refresh")}
							shortLabel={t("actions.retry")}
							variant="outline"
							disabled={busy}
							onClick={() => {
								command.reset();
								void account.refetch();
							}}
						/>
					)}
					{current?.account && !selectedStandalone && (
						<ActionButton
							label={t("trackingAccount.disconnect")}
							shortLabel={t("actions.disconnect")}
							variant="ghost"
							className="text-destructive hover:bg-destructive-soft hover:text-destructive sm:ml-auto"
							disabled={busy}
							onClick={() => command.mutate("disconnect")}
							aria-busy={
								command.isPending && command.variables === "disconnect"
							}
						/>
					)}
				</fieldset>
				<Dialog
					open={pendingSwitch !== null}
					onOpenChange={(open) => {
						if (!open && !busy) setPendingSwitch(null);
					}}
				>
					<DialogContent showCloseButton={false} finalFocus={credentialInput}>
						<DialogHeader>
							<DialogTitle>{t("trackingAccount.switchTitle")}</DialogTitle>
							<DialogDescription>
								{t("trackingAccount.switchDescription", {
									previous: pendingSwitch?.previousName,
									next: pendingSwitch?.candidate.account.name,
								})}
							</DialogDescription>
						</DialogHeader>
						<DialogFooter>
							<Button
								type="button"
								variant="outline"
								disabled={busy}
								onClick={() => setPendingSwitch(null)}
							>
								{t("actions.cancel")}
							</Button>
							<ActionButton
								label={t("trackingAccount.confirm")}
								type="button"
								disabled={busy || !pendingSwitch}
								aria-busy={busy && command.variables === "confirm"}
								onClick={() => command.mutate("confirm")}
							/>
						</DialogFooter>
					</DialogContent>
				</Dialog>
				{account.error && !current && (
					<div role="alert" className="space-y-2">
						<p>{account.error?.message}</p>
					</div>
				)}
			</CardContent>
		</Card>
	);
}
