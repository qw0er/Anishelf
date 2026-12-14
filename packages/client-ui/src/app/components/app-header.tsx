import { offlineCachePath } from "@anishelf/contracts/offline-cache";
import {
	CalendarDays,
	FolderOpen,
	History,
	Library,
	ListChecks,
	Rss,
	Settings,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import { IdentificationIndicator } from "../../features/anime/ui.js";
import LanguageToggle from "../../shared/components/language-toggle.js";
import ThemeToggle from "../../shared/components/theme-toggle.js";
import { buttonStyles } from "../../shared/components/ui/button.js";
import { Tooltip } from "../../shared/components/ui/tooltip.js";

import { useMediaQuery } from "../../shared/hooks/use-media-query.js";
export default function AppHeader({
	pending = false,
	identificationEnabled = false,
}: {
	pending?: boolean;
	identificationEnabled?: boolean;
}) {
	const { t } = useTranslation();
	const { pathname, search } = useLocation();
	const scheduleActive =
		pathname === "/schedule" ||
		(pathname.startsWith("/anime/") &&
			new URLSearchParams(search).get("library") === "/schedule");
	const browseEntries = [
		{
			to: "/",
			label: t("app.library"),
			icon: Library,
			active:
				!scheduleActive && (pathname === "/" || pathname.startsWith("/anime/")),
		},
		{
			to: "/history",
			label: t("app.history"),
			icon: History,
			active: pathname === "/history",
		},
		{
			to: "/schedule",
			label: t("schedule.tab"),
			icon: CalendarDays,
			active: scheduleActive,
		},
	] as const;
	const compact = useMediaQuery("(width < 768px)");
	const [subscription, review, files] = [
		{
			to: "/subscriptions",
			label: t("acquisition.manager.title"),
			icon: Rss,
			active: pathname === "/subscriptions",
		},
		{
			to: "/review",
			label: t("review.title"),
			icon: ListChecks,
			active: pathname === "/review",
		},
		{
			to: "/directories/root",
			label: t("app.files"),
			icon: FolderOpen,
			active:
				pathname.startsWith("/directories/") ||
				pathname === "/prepared-media" ||
				pathname === offlineCachePath ||
				pathname.startsWith(`${offlineCachePath}/`),
		},
	] as const;
	const manageEntries = compact
		? [
				{
					to: "/manage",
					label: t("app.manage"),
					icon: ListChecks,
					active:
						pathname === "/manage" ||
						subscription.active ||
						review.active ||
						files.active,
				},
			]
		: [subscription, review, files];
	const settingsActive = pathname === "/settings";

	return (
		<header className="app-shell-header" inert={pending}>
			<div className="app-brand-row">
				<Link className="app-brand" to="/" aria-label={t("app.name")}>
					<span className="app-brand-mark" aria-hidden="true">
						<Library size={16} />
					</span>
					<span>{t("app.name")}</span>
				</Link>
			</div>
			<nav aria-label={t("app.primaryNavigation")} className="app-navigation">
				<div className="app-navigation-items">
					<span className="app-nav-group-label" aria-hidden="true">
						{t("app.browse")}
					</span>
					{browseEntries.map(({ to, label, icon: Icon, active }) => (
						<Tooltip key={to} content={label}>
							<Link
								to={to}
								aria-label={label}
								aria-current={active ? "page" : undefined}
								className={`${buttonStyles("ghost")} header-nav-link app-nav-item ${active ? "app-nav-active" : ""}`}
							>
								<span className="header-nav-icon-slot" aria-hidden="true">
									<Icon size={20} className="header-nav-icon" />
								</span>
								<span className="header-nav-label">{label}</span>
							</Link>
						</Tooltip>
					))}

					<span className="app-nav-group-label" aria-hidden="true">
						{t("app.manage")}
					</span>
					{manageEntries.map(({ to, label, icon: Icon, active }, index) => (
						<Tooltip key={to} content={label}>
							<Link
								to={to}
								aria-label={label}
								aria-current={active ? "page" : undefined}
								className={`${buttonStyles("ghost")} header-nav-link app-nav-item ${active ? "app-nav-active" : ""} ${index === 0 ? "app-nav-management" : ""}`}
							>
								<span className="header-nav-icon-slot">
									{to === "/review" || to === "/manage" ? (
										<IdentificationIndicator enabled={identificationEnabled} />
									) : (
										<Icon
											size={20}
											aria-hidden="true"
											className="header-nav-icon"
										/>
									)}
								</span>
								<span className="header-nav-label">{label}</span>
							</Link>
						</Tooltip>
					))}

					<Tooltip content={t("app.settings")}>
						<Link
							to="/settings"
							aria-label={t("app.settings")}
							aria-current={settingsActive ? "page" : undefined}
							className={`${buttonStyles("ghost")} header-nav-link app-nav-item app-nav-settings ${settingsActive ? "app-nav-active" : ""}`}
						>
							<span className="header-nav-icon-slot" aria-hidden="true">
								<Settings size={20} className="header-nav-icon" />
							</span>
							<span className="header-nav-label">{t("app.settings")}</span>
						</Link>
					</Tooltip>
				</div>
			</nav>
			<div className="app-preferences">
				<LanguageToggle />
				<ThemeToggle />
			</div>
		</header>
	);
}
