import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
	FieldError,
} from "@anishelf/client-ui";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type {
	DesktopBridge,
	DesktopLoginItemState,
	DesktopPreferences,
} from "../../ipc/desktop.js";
import { PreferenceSwitch } from "./preference-switch.js";
import { StartupSettings } from "./startup-settings.js";

export function DesktopBehaviorSettings({
	desktop,
}: {
	desktop: DesktopBridge;
}) {
	const { t } = useTranslation();
	const [settings, setSettings] = useState<{
		preferences: DesktopPreferences;
		launchAtLogin: DesktopLoginItemState;
	} | null>();

	useEffect(() => {
		let active = true;
		void Promise.all([
			desktop.getPreferences(),
			desktop.getLaunchAtLogin(),
		]).then(
			([preferences, launchAtLogin]) => {
				if (active) setSettings({ preferences, launchAtLogin });
			},
			(error: unknown) => {
				if (!active) return;
				console.warn("desktop.settings_load_failed", { error });
				setSettings(null);
			},
		);
		return () => {
			active = false;
		};
	}, [desktop]);

	async function savePreference(
		key: keyof DesktopPreferences,
		enabled: boolean,
	) {
		await desktop.setPreference(key, enabled);
		setSettings(
			(current) =>
				current && {
					...current,
					preferences: { ...current.preferences, [key]: enabled },
				},
		);
	}

	async function saveLaunchAtLogin(enabled: boolean) {
		await desktop.setLaunchAtLogin(enabled);
		setSettings(
			(current) =>
				current && {
					...current,
					launchAtLogin: { ...current.launchAtLogin, enabled },
				},
		);
	}

	if (settings === undefined) return null;
	if (settings === null)
		return <FieldError>{t("desktopSettings.loadFailed")}</FieldError>;
	return (
		<>
			<StartupSettings
				status={settings.launchAtLogin}
				startHiddenAtLogin={settings.preferences.startHiddenAtLogin}
				setLaunchAtLogin={saveLaunchAtLogin}
				setStartHiddenAtLogin={(enabled) =>
					savePreference("startHiddenAtLogin", enabled)
				}
			/>
			<WindowSettings
				preferences={settings.preferences}
				setPreference={savePreference}
			/>
		</>
	);
}

function WindowSettings({
	preferences,
	setPreference,
}: {
	preferences: DesktopPreferences;
	setPreference: DesktopBridge["setPreference"];
}) {
	const { t } = useTranslation();
	const saveError = t("desktopSettings.saveFailed");
	const background = preferences.keepRunningInBackground;
	const descriptionId = "window-and-tray-description";

	return (
		<Card className="settings-section lg:grid">
			<CardHeader>
				<CardTitle>{t("desktopSettings.title")}</CardTitle>
				<CardDescription id={descriptionId}>
					{t("desktopSettings.description")}
				</CardDescription>
			</CardHeader>
			<CardContent>
				<PreferenceSwitch
					id="keep-running-in-background"
					label={t("desktopSettings.keepRunningInBackground")}
					describedBy={descriptionId}
					checked={background}
					save={(enabled) => setPreference("keepRunningInBackground", enabled)}
					saveError={saveError}
				/>
				<PreferenceSwitch
					id="show-tray-icon"
					label={t("desktopSettings.showTrayIcon")}
					describedBy={background ? descriptionId : undefined}
					checked={background || preferences.showTrayIcon}
					disabled={background}
					save={(enabled) => setPreference("showTrayIcon", enabled)}
					saveError={saveError}
				/>
			</CardContent>
		</Card>
	);
}
