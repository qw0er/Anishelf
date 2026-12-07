import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "../../../../shared/components/ui/tabs.js";
import { useMediaQuery } from "../../../../shared/hooks/use-media-query.js";

export function WorkDetailContent({
	episodes,
	info,
	related,
	metadataStatus,
}: {
	episodes: ReactNode;
	info: ReactNode;
	related: ReactNode;
	metadataStatus?: ReactNode;
}) {
	const { t } = useTranslation();
	const wide = useMediaQuery("(min-width: 48rem)");
	// Wide layouts show all three sections while preserving their mounted state.
	const panelProps = wide
		? {
				hidden: false,
				inert: false,
				role: undefined,
				tabIndex: undefined,
				"aria-labelledby": undefined,
			}
		: {};
	return (
		<Tabs defaultValue="episodes" className="stack-page">
			<TabsList className="grid w-full grid-cols-3 md:hidden">
				<TabsTrigger value="episodes">
					<span className="truncate">{t("anime.episodes")}</span>
				</TabsTrigger>
				<TabsTrigger value="info">
					<span className="truncate">{t("anime.scheduleInfo")}</span>
				</TabsTrigger>
				<TabsTrigger value="related">
					<span className="truncate">{t("anime.related")}</span>
				</TabsTrigger>
			</TabsList>
			<div className="work-detail-body">
				<div className="work-detail-grid">
					<TabsContent
						value="episodes"
						keepMounted
						className="min-w-0"
						{...panelProps}
					>
						{episodes}
					</TabsContent>
					<aside className="min-w-0 md:flex md:flex-col md:gap-4">
						<TabsContent
							value="info"
							keepMounted
							className="space-y-4 md:space-y-0 md:contents"
							{...panelProps}
						>
							<div className="space-y-4">{info}</div>
							{metadataStatus && (
								<div className="md:order-last">{metadataStatus}</div>
							)}
						</TabsContent>
						<TabsContent value="related" keepMounted {...panelProps}>
							{related}
						</TabsContent>
					</aside>
				</div>
			</div>
		</Tabs>
	);
}
