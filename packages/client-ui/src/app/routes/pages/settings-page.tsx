import {
	ArrowLeft,
	ChevronRight,
	Download,
	FolderOpen,
	Info,
	Monitor,
	Play,
	UserRound,
} from "lucide-react";
import { type ReactNode, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import {
	QbittorrentSettings,
	RssSettings,
	SourceSettings,
	WatchingSettings,
} from "../../../features/acquisition/ui.js";
import { TrackingAccountSettings } from "../../../features/anime/ui.js";
import { usePreparationContext } from "../../../features/media/public.js";
import {
	AboutSettings,
	MetadataSourceSettings,
	PreparationProfileSettings,
	ResourceSettings,
} from "../../../features/settings/ui.js";
import LanguageToggle from "../../../shared/components/language-toggle.js";
import { PageHeader } from "../../../shared/components/page-header.js";
import ThemeToggle from "../../../shared/components/theme-toggle.js";
import { buttonStyles } from "../../../shared/components/ui/button.js";
import { SecuritySettings } from "../../auth/security-settings.js";
import { ServerConnectionLink } from "../../components/server-connection-link.js";
import { useAppRuntime } from "../../runtime/context.js";

const settingsSections = [
	"library",
	"playback",
	"downloads",
	"account",
	"desktop",
	"about",
] as const;
const sectionIcons = {
	library: FolderOpen,
	playback: Play,
	downloads: Download,
	account: UserRound,
	desktop: Monitor,
	about: Info,
};
type SettingsSection = (typeof settingsSections)[number];

function isSettingsSection(value: string | null): value is SettingsSection {
	return settingsSections.some((section) => section === value);
}

function sectionPath(
	params: URLSearchParams,
	section: SettingsSection,
): string {
	const next = new URLSearchParams(params);
	next.delete("checkUpdates");
	next.set("section", section);
	return `/settings?${next.toString()}`;
}

export function SettingsPage({
	externalPlayerSettings,
	desktopSettings,
	showSecuritySettings = true,
}: {
	externalPlayerSettings: ReactNode;
	desktopSettings?: ReactNode;
	showSecuritySettings?: boolean | undefined;
}) {
	const preparation = usePreparationContext();
	const { t } = useTranslation();
	const [params, setParams] = useSearchParams();
	const clearCheckUpdates = useCallback(() => {
		setParams(
			(current) => {
				if (!current.has("checkUpdates")) return current;
				const next = new URLSearchParams(current);
				next.delete("checkUpdates");
				return next;
			},
			{ replace: true },
		);
	}, [setParams]);
	const requestedSection = params.get("section");
	const hasExplicitSection =
		isSettingsSection(requestedSection) &&
		(requestedSection !== "desktop" || Boolean(desktopSettings));
	const activeSection: SettingsSection = hasExplicitSection
		? (requestedSection as SettingsSection)
		: "library";
	const { settings, scanning, scanPending } = useAppRuntime();
	const metadataProvider = settings?.defaultMetadataProvider ?? "anilist";
	return settings ? (
		<div className="stack-page">
			<div className={hasExplicitSection ? "max-lg:hidden" : undefined}>
				<PageHeader title={t("settingsPage.title")} />
			</div>
			{hasExplicitSection && (
				<div className="flex items-center gap-2.5 lg:hidden">
					<Link
						to="/settings"
						className={buttonStyles("outline", "rounded-full", "sm")}
					>
						<ArrowLeft size={15} aria-hidden="true" />
						{t("settingsPage.title")}
					</Link>
					<h2 className="truncate text-base font-bold tracking-tight">
						{t(`settingsPage.sections.${activeSection}`)}
					</h2>
				</div>
			)}
			{/* Compact mobile Appearance & Language card (replaces cramped top bar controls) */}
			{!hasExplicitSection && (
				<section className="divide-y rounded-2xl border bg-card px-4 shadow-surface md:hidden">
					<div className="flex items-center justify-between gap-3 py-2.5">
						<span className="text-sm font-medium">{t("app.appearance")}</span>
						<ThemeToggle />
					</div>
					<div className="flex items-center justify-between gap-3 py-2.5">
						<span className="text-sm font-medium">{t("app.language")}</span>
						<LanguageToggle />
					</div>
				</section>
			)}
			<div className="settings-layout">
				<nav
					aria-label={t("settingsPage.sections.label")}
					className={`settings-navigation overflow-hidden rounded-2xl border bg-card shadow-surface lg:p-2 ${hasExplicitSection ? "max-lg:hidden" : ""}`}
				>
					<div className="divide-y lg:space-y-0.5 lg:divide-y-0">
						{settingsSections.map((section) => {
							if (section === "desktop" && !desktopSettings) return null;
							const Icon = sectionIcons[section];
							const active = activeSection === section;
							return (
								<Link
									key={section}
									aria-label={t(`settingsPage.sections.${section}`)}
									to={sectionPath(params, section)}
									aria-current={active ? "page" : undefined}
									className={`touch-control flex w-full items-center gap-3 px-4 py-3.5 text-sm transition-colors lg:rounded-xl lg:px-3 lg:py-2.5 ${
										active
											? "lg:bg-nav-active font-semibold text-foreground"
											: "font-medium text-foreground lg:text-muted-foreground hover:bg-accent hover:text-foreground"
									}`}
								>
									<span
										aria-hidden="true"
										className={`flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary lg:size-auto lg:bg-transparent ${
											active
												? "text-foreground lg:text-primary"
												: "text-foreground lg:text-muted-foreground"
										}`}
									>
										<Icon size={17} />
									</span>
									<span className="min-w-0 flex-1">
										<span className="block truncate font-semibold lg:font-medium">
											{t(`settingsPage.sections.${section}`)}
										</span>
										<span className="block truncate text-xs font-normal text-muted-foreground lg:hidden">
											{t(`settingsPage.sectionDescriptions.${section}`)}
										</span>
									</span>
									<ChevronRight
										size={16}
										aria-hidden="true"
										className="shrink-0 text-muted-foreground lg:hidden"
									/>
								</Link>
							);
						})}
					</div>
				</nav>
				<div
					className={`settings-content min-w-0 ${hasExplicitSection ? "" : "max-lg:hidden"}`}
				>
					{desktopSettings && (
						<div
							className={activeSection === "desktop" ? "stack-page" : "hidden"}
							data-settings-section="desktop"
						>
							{desktopSettings}
						</div>
					)}
					{activeSection === "about" && (
						<AboutSettings
							autoCheckKey={params.get("checkUpdates")}
							onAutoCheckStarted={clearCheckUpdates}
						/>
					)}
					<div
						className={activeSection === "library" ? "stack-page" : "hidden"}
						data-settings-section="library"
					>
						<MetadataSourceSettings />
						<ResourceSettings
							settings={settings}
							disabled={scanning || scanPending}
						/>
					</div>
					<div
						className={activeSection === "playback" ? "stack-page" : "hidden"}
						data-settings-section="playback"
					>
						<PreparationProfileSettings preparation={preparation} />
						{externalPlayerSettings}
					</div>
					<div
						className={activeSection === "downloads" ? "stack-page" : "hidden"}
						data-settings-section="downloads"
					>
						<WatchingSettings />
						<RssSettings />
						<SourceSettings />
						<QbittorrentSettings />
					</div>
					<div
						className={activeSection === "account" ? "stack-page" : "hidden"}
						data-settings-section="account"
					>
						<TrackingAccountSettings
							key={metadataProvider}
							metadataProvider={metadataProvider}
						/>
						{showSecuritySettings && <SecuritySettings />}
					</div>
				</div>
			</div>
		</div>
	) : (
		<div className="stack-page">
			<section role="alert">{t("errors.settingsUnavailable")}</section>
			{desktopSettings ?? <ServerConnectionLink />}
		</div>
	);
}
