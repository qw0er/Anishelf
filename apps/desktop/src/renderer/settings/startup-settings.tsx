import { Card, CardContent, CardHeader, CardTitle } from "@anishelf/client-ui";
import { useTranslation } from "react-i18next";
import type { DesktopLoginItemState } from "../../ipc/desktop.js";
import { PreferenceCheckbox } from "./preference-checkbox.js";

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

	return (
		<Card className="settings-section lg:grid">
			<CardHeader>
				<CardTitle>{t("startupSettings.title")}</CardTitle>
			</CardHeader>
			<CardContent className="space-y-4">
				<PreferenceCheckbox
					id="launch-at-login"
					label={t("startupSettings.launchAtLogin")}
					description={
						status.supported ? undefined : t("startupSettings.unavailable")
					}
					checked={status.enabled}
					disabled={!status.supported}
					save={setLaunchAtLogin}
					saveError={saveError}
				/>
				{status.supported && (
					<PreferenceCheckbox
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
