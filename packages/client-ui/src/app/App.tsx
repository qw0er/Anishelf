import "../shared/i18n.js";
import { offlineCachePath } from "@anishelf/contracts/offline-cache";
import {
	Outlet,
	ScrollRestoration,
	useLocation,
	useNavigation,
} from "react-router";
import {
	IdentificationStatus,
	TrackingOperationMonitor,
} from "../features/anime/ui.js";
import {
	PreparationMonitor,
	PreparationProvider,
} from "../features/media/ui.js";
import { resourceContext } from "../features/resources/public.js";
import { QueryScope } from "../shared/api/queries.js";
import { useSessionCheck } from "./auth/use-session-check.js";
import AppHeader from "./components/app-header.js";
import { NavigationPending } from "./components/navigation-pending.js";
import { useAppRuntimeState } from "./runtime/use-app-runtime.js";

function isImmersivePlaybackPath(pathname: string): boolean {
	if (pathname.startsWith("/files/") && !pathname.endsWith("/locate")) {
		return true;
	}
	return pathname.startsWith(`${offlineCachePath}/`);
}

export default function App() {
	const runtime = useAppRuntimeState();
	const navigation = useNavigation();
	const { pathname } = useLocation();
	const resources = resourceContext(runtime.settings, runtime.library);
	const immersive = isImmersivePlaybackPath(pathname);
	useSessionCheck();
	return (
		<QueryScope value={resources.scope}>
			<PreparationProvider>
				<div
					className="app-shell min-h-screen bg-background"
					data-immersive={immersive ? "true" : undefined}
				>
					<AppHeader identificationEnabled={resources.ready} />
					<ScrollRestoration
						getKey={(location) => `${location.pathname}${location.search}`}
					/>
					<main
						className="page-container page-content"
						aria-busy={navigation.state !== "idle"}
					>
						<NavigationPending />
						<Outlet context={runtime} />
					</main>
					<PreparationMonitor />
					<TrackingOperationMonitor />
					<IdentificationStatus
						key={resources.identity}
						enabled={resources.ready}
					/>
				</div>
			</PreparationProvider>
		</QueryScope>
	);
}
