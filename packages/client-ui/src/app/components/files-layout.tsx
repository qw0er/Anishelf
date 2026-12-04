import { offlineCachePath } from "@anishelf/contracts/offline-cache";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext } from "react";
import { useTranslation } from "react-i18next";
import { Link, Outlet, useLocation, useOutletContext } from "react-router";
import { PreparedMediaPage } from "../../features/media/ui.js";

import type { AppRuntime } from "../runtime/context.js";

const FilesOfflineCacheContext = createContext(false);

export function useFilesNavigation() {
	const offlineCache = useContext(FilesOfflineCacheContext);
	return <FilesNavigation offlineCache={offlineCache} />;
}

export function FilesNavigation({
	offlineCache = false,
}: {
	offlineCache?: boolean;
}) {
	const { t } = useTranslation();
	const { pathname } = useLocation();
	const links = [
		{
			path: "/directories/root",
			label: "preparedMedia.originals",
			active: pathname.startsWith("/directories/"),
		},
		{
			path: "/prepared-media",
			label: "preparedMedia.title",
			active: pathname === "/prepared-media",
		},
	];
	if (offlineCache)
		links.push({
			path: offlineCachePath,
			label: "offlineCache.title",
			active:
				pathname === offlineCachePath ||
				pathname.startsWith(`${offlineCachePath}/`),
		});
	return (
		<nav
			aria-label={t("app.files")}
			className="segmented-control max-w-full overflow-x-auto no-scrollbar"
		>
			{links.map(({ path, label, active }) => (
				<Link
					key={path}
					to={path}
					aria-current={active ? "page" : undefined}
					className={`segmented-item touch-control ${active ? "segmented-item-active" : ""}`}
				>
					{t(label)}
				</Link>
			))}
		</nav>
	);
}

export function FilesLayout({
	offlineCache = false,
}: {
	offlineCache?: boolean;
}) {
	const runtime = useOutletContext<AppRuntime>();
	return (
		<FilesOfflineCacheContext.Provider value={offlineCache}>
			<Outlet context={runtime} />
		</FilesOfflineCacheContext.Provider>
	);
}

export function PreparedMediaRoute() {
	const client = useQueryClient();
	const subNavigation = useFilesNavigation();
	return (
		<PreparedMediaPage
			subNavigation={subNavigation}
			onDeleted={() => {
				void client.invalidateQueries({ queryKey: ["playback-assets"] });
				void client.invalidateQueries({ queryKey: ["compatibility"] });
			}}
		/>
	);
}
