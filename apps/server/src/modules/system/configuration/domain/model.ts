import type { MediaToolsConfig } from "@anishelf/media-tools";
import type { LoggingConfig } from "../../../../platform/logging/config.js";
import type { StorageLayout } from "../../../../platform/storage-layout.js";
/** Validated startup settings resolved from defaults and environment variables. */
export interface DeploymentConfig extends StorageLayout {
	host: string;
	port: number;
	publicOrigin?: string;
	allowedHosts?: readonly string[];
	trustedProxies?: readonly string[];
	initialResourceRoots?: string[];
	qbittorrentApiUrl?: string;
	jikanBaseUrl?: string;
	bundledQbittorrentConnectionFile?: string;
	bundledJackettConfigFile?: string;
	frontendDir?: string;
	logging: LoggingConfig;
	mediaTools: MediaToolsConfig;
}
export type { PersistentSettings } from "../settings.js";
