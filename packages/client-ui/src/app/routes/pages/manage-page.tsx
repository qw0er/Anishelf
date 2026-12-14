import { offlineCachePath } from "@anishelf/contracts/offline-cache";
import {
	ChevronRight,
	FolderOpen,
	HardDrive,
	ListChecks,
	type LucideIcon,
	MonitorPlay,
	Rss,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

function ManageLink({
	to,
	label,
	icon: Icon,
}: {
	to: string;
	label: string;
	icon: LucideIcon;
}) {
	return (
		<Link
			to={to}
			onClick={() => console.debug("[Manage] Opening destination.", { to })}
			className="flex min-h-14 items-center gap-3 px-4 py-3 text-sm font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
		>
			<Icon className="size-5 text-muted-foreground" aria-hidden="true" />
			{label}
			<ChevronRight
				className="ml-auto size-4 text-muted-foreground"
				aria-hidden="true"
			/>
		</Link>
	);
}

export function ManagePage({ offlineCache }: { offlineCache: boolean }) {
	const { t } = useTranslation();
	return (
		<section className="flex w-full max-w-2xl flex-col gap-6">
			<h1 className="page-title">{t("app.manage")}</h1>
			{[
				{
					title: t("app.library"),
					links: (
						<>
							<ManageLink
								to="/subscriptions"
								label={t("acquisition.manager.title")}
								icon={Rss}
							/>
							<ManageLink
								to="/directories/root"
								label={t("app.files")}
								icon={FolderOpen}
							/>
							<ManageLink
								to="/review"
								label={t("review.title")}
								icon={ListChecks}
							/>
						</>
					),
				},
				{
					title: t("app.storage"),
					links: (
						<>
							<ManageLink
								to="/prepared-media"
								label={t("preparedMedia.title")}
								icon={MonitorPlay}
							/>
							{offlineCache && (
								<ManageLink
									to={offlineCachePath}
									label={t("offlineCache.title")}
									icon={HardDrive}
								/>
							)}
						</>
					),
				},
			].map(({ title, links }) => (
				<div key={title} className="space-y-2">
					<h2 className="px-1 text-sm font-medium text-muted-foreground">
						{title}
					</h2>
					<div className="divide-y overflow-hidden rounded-2xl border bg-card">
						{links}
					</div>
				</div>
			))}
		</section>
	);
}
