import { useTranslation } from "react-i18next";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "../../../shared/components/ui/card.js";
import { StatusBadge } from "../../../shared/components/ui/status-badge.js";
import { DownloadDestinationSettings } from "../downloads/destination-settings.js";
import {
	QbittorrentApiSettings,
	useQbittorrentConnection,
} from "./api-settings.js";

export function QbittorrentSettings() {
	const { t } = useTranslation();
	const connection = useQbittorrentConnection();
	const connectionStatus = connection.data
		? t(
				connection.data.state === "configured"
					? connection.data.bundled
						? "acquisition.connection.bundled"
						: "acquisition.connection.external"
					: "acquisition.connection.unconfigured",
			)
		: null;
	return (
		<Card className="settings-section lg:grid">
			<CardHeader>
				<CardTitle>{t("acquisition.webui.title")}</CardTitle>
				{connectionStatus && (
					<div role="status">
						<StatusBadge>{connectionStatus}</StatusBadge>
					</div>
				)}
			</CardHeader>
			<CardContent className="flex min-w-0 flex-col gap-5 lg:max-w-2xl">
				<QbittorrentApiSettings />
				<DownloadDestinationSettings />
			</CardContent>
		</Card>
	);
}
