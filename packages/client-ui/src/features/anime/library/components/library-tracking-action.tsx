import { trackingScopeId } from "@anishelf/contracts/tracking";

import { Link2, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import type {
	AnimeLibraryResponse,
	TrackingAccountResponse,
} from "../../../../shared/api/contracts.js";
import { Button } from "../../../../shared/components/ui/button.js";
import { Tooltip } from "../../../../shared/components/ui/tooltip.js";
import { TrackingRefreshHint } from "../../tracking/public.js";

export function LibraryTrackingAction({
	account,
	snapshot,
	refresh,
}: {
	account: TrackingAccountResponse | undefined;
	snapshot: NonNullable<AnimeLibraryResponse["tracking"]> | undefined;
	refresh: { isPending: boolean; mutate(): void };
}) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	if (!account || !trackingScopeId(account))
		return (
			<Tooltip content={t("trackingList.connect")}>
				<Button
					variant="outline"
					className="responsive-action"
					aria-label={t("trackingList.connect")}
					onClick={() => void navigate("/settings")}
				>
					<Link2 className="size-4" aria-hidden="true" />
					<span className="min-w-0">{t("trackingList.connect")}</span>
				</Button>
			</Tooltip>
		);
	const refreshing = refresh.isPending || Boolean(snapshot?.refreshing);
	const connected = account.state === "connected";
	if (!account.provider.capabilities.supportsRefresh)
		return (
			<span className="text-sm text-muted-foreground">
				{t("trackingAccount.localName")}
			</span>
		);
	return (
		<Tooltip
			content={
				<TrackingRefreshHint snapshot={snapshot} refreshing={refreshing} />
			}
		>
			<Button
				variant="outline"
				size="sm"
				className="shrink-0 gap-2 rounded-[10px]"
				disabled={refreshing || !connected}
				onClick={() => refresh.mutate()}
				aria-label={t("trackingList.refresh")}
				aria-busy={refreshing}
			>
				<span
					aria-hidden="true"
					className={`size-2 shrink-0 rounded-full ${connected ? "bg-success" : "bg-warning"}`}
				/>
				<span className="truncate">{account.provider.name}</span>
				<RefreshCw
					className={`size-3.5 text-muted-foreground ${refreshing ? "motion-safe:animate-spin" : ""}`}
					aria-hidden="true"
				/>
			</Button>
		</Tooltip>
	);
}
