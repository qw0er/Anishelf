import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@anishelf/client-ui";
import { useTranslation } from "react-i18next";
import type { DesktopLoginItemState } from "../../ipc/desktop.js";
import { PreferenceSwitch } from "./preference-switch.js";

export function StartupSettings({
	status,
	startHiddenAtLogin,
	setLaunchAtLogin,
	setStartHiddenAtLogin,
}: {
	status: DesktopLoginItemState;
	startHiddenAtLogin: boolean;
	setLaunchAtLogin(enabled: boolean): Promise<void>;
	setStartHiddenAtLogin(enabled: boolean): Promise<void>;
}) {
	const { t } = useTranslation();
	const saveError = t("startupSettings.saveFailed");
	const unavailableDescriptionId = status.supported
		? undefined
		: "startup-unavailable";

	return (
		<Card className="settings-section lg:grid">
			<CardHeader>
				<CardTitle>{t("startupSettings.title")}</CardTitle>
				{unavailableDescriptionId && (
					<CardDescription id={unavailableDescriptionId}>
						{t("startupSettings.unavailable")}
					</CardDescription>
				)}
			</CardHeader>
			<CardContent>
				<PreferenceSwitch
					id="launch-at-login"
					label={t("startupSettings.launchAtLogin")}
					describedBy={unavailableDescriptionId}
					checked={status.enabled}
					disabled={!status.supported}
					save={setLaunchAtLogin}
					saveError={saveError}
				/>
				{status.supported && (
					<PreferenceSwitch
						id="start-hidden-at-login"
						label={t("startupSettings.startHiddenAtLogin")}
						checked={startHiddenAtLogin}
						save={setStartHiddenAtLogin}
						saveError={saveError}
					/>
				)}
			</CardContent>
		</Card>
	);
}
