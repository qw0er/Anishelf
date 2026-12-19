import { constants, readFileSync } from "node:fs";
import { access, mkdir, stat } from "node:fs/promises";
import { isIP } from "node:net";
import { delimiter, join } from "node:path";
import ipaddr from "ipaddr.js";
import { userDataDir, userLogDir } from "platformdirs";
import {
	deploymentDefaults,
	logLevels,
} from "../../../../platform/deployment-defaults.js";
import type {
	LoggingConfig,
	LogLevel,
} from "../../../../platform/logging/config.js";
import { isFullyQualifiedPath } from "../../../../platform/paths.js";
import { storageRules } from "../../../../platform/storage.js";
import {
	resolveStorageLayout,
	validateCacheSeparation,
} from "../../../../platform/storage-layout.js";
import { DomainError } from "../../../../shared/errors.js";
import type { DeploymentConfig } from "../domain/model.js";

type Environment = Readonly<Record<string, string | undefined>>;

function invalid(message: string, cause?: unknown): never {
	throw new DomainError("CONFIG_INVALID", message, { cause });
}

function absolutePath(value: string, name: string): string {
	if (
		value.trim() === "" ||
		value.includes("\0") ||
		!isFullyQualifiedPath(value)
	) {
		invalid(`${name} must be an absolute filesystem path.`);
	}
	return value;
}

function trustedProxies(value: string): string[] {
	const entries = value.split(",").map((entry) => entry.trim());
	if (entries.length > 64)
		invalid("ANISHELF_TRUSTED_PROXIES allows at most 64 entries.");
	for (const entry of entries) {
		if (["loopback", "linklocal", "uniquelocal"].includes(entry)) continue;
		try {
			if (entry.includes("/")) ipaddr.parseCIDR(entry);
			else ipaddr.parse(entry);
		} catch {
			invalid(
				"ANISHELF_TRUSTED_PROXIES must contain comma-separated IP addresses, CIDRs or loopback/linklocal/uniquelocal aliases.",
			);
		}
	}
	return entries;
}

function allowedHosts(value: string): string[] {
	if (!value.trim()) return [];
	const entries = value.split(",").map((entry) => entry.trim());
	if (entries.length > 64)
		invalid("ANISHELF_ALLOWED_HOSTS allows at most 64 entries.");
	return entries.map((entry) => {
		try {
			if (!/^[a-zA-Z0-9.[\]:-]+$/.test(entry))
				throw new Error("Invalid hostname");
			const url = new URL(`http://${entry}`);
			// Require a hostname/IP only, with bracketed IPv6. Reject ports, even :80.
			if (entry.toLowerCase() !== url.hostname)
				throw new Error("Expected a hostname without a port");
			return url.hostname;
		} catch {
			return invalid(
				"ANISHELF_ALLOWED_HOSTS must contain comma-separated hostnames or IP addresses without ports or wildcards.",
			);
		}
	});
}

function initialRoots(env: Environment): string[] | undefined {
	const value = env.ANISHELF_INITIAL_RESOURCE_ROOTS;
	if (value === undefined) return undefined;
	const paths = value.split(delimiter).map((path) => path.trim());
	if (paths.length > 64)
		invalid(
			`ANISHELF_INITIAL_RESOURCE_ROOTS must contain at most 64 absolute paths separated by "${delimiter}".`,
		);
	return paths.map((path) =>
		absolutePath(path, "ANISHELF_INITIAL_RESOURCE_ROOTS"),
	);
}

function serviceUrl(
	env: Environment,
	key: "ANISHELF_QBITTORRENT_API_URL" | "ANISHELF_JIKAN_BASE_URL",
): string | undefined {
	const value = env[key];
	if (value === undefined || !value.trim()) return undefined;
	try {
		const trimmed = value.trim();
		if (
			trimmed.length > 2048 ||
			[...trimmed].some((character) => character.charCodeAt(0) <= 32) ||
			trimmed.includes("\\")
		)
			throw new Error();
		const url = new URL(trimmed);
		if (
			!["http:", "https:"].includes(url.protocol) ||
			url.username ||
			url.password ||
			url.search ||
			url.hash
		)
			throw new Error();
		url.pathname = `${url.pathname.replace(/\/+$/, "")}/`;
		return url.href;
	} catch {
		// Keep credential-bearing input out of diagnostics.
	}
	invalid(
		`${key} must be an absolute HTTP(S) URL without credentials, query or fragment.`,
	);
}

function defaultDataDir(): string {
	return userDataDir("anishelf", false);
}

function systemService(env: Environment): boolean {
	if (process.platform !== "linux" || !env.INVOCATION_ID) return false;
	try {
		return isSystemServiceCgroup(readFileSync("/proc/self/cgroup", "utf8"));
	} catch {
		return false;
	}
}

export function isSystemServiceCgroup(cgroups: string): boolean {
	return cgroups.split("\n").some((line) => {
		const path = line.split(":").slice(2).join(":");
		const segments = path.split("/");
		return (
			segments.includes("system.slice") && !segments.includes("user.slice")
		);
	});
}

function positiveInteger(
	value: string | undefined,
	fallback: number,
	name: string,
): number {
	if (value === undefined) return fallback;
	const parsed = Number(value);
	if (!/^\d+$/.test(value) || !Number.isSafeInteger(parsed) || parsed < 1) {
		invalid(`${name} must be a positive safe integer.`);
	}
	return parsed;
}

function parseHttpOrigin(value: string, name: string): string {
	try {
		const url = new URL(value);
		if (
			!/^https?:\/\/[^/?#\s\\]+\/?$/.test(value) ||
			url.username ||
			url.password ||
			url.pathname !== "/" ||
			url.search ||
			url.hash
		) {
			throw new Error("Expected an HTTP(S) origin");
		}
		return url.origin;
	} catch (cause) {
		invalid(
			`${name} must be an HTTP(S) origin without credentials, path, query or fragment.`,
			cause,
		);
	}
}

/** Resolve and validate startup environment variables without filesystem effects. */
export function parseDeploymentConfig(
	env: Environment = process.env,
): DeploymentConfig {
	if (env.ANISHELF_CONFIG !== undefined) {
		invalid(
			"ANISHELF_CONFIG is no longer supported. Set ANISHELF_DATA_DIR to your existing data directory and migrate other TOML settings to environment variables.",
		);
	}
	const host = env.ANISHELF_HOST ?? deploymentDefaults.host;
	if (!isIP(host)) {
		invalid("ANISHELF_HOST must be an IPv4 or IPv6 address.");
	}
	const rawPort = env.ANISHELF_PORT ?? String(deploymentDefaults.port);
	const port = Number(rawPort);
	if (
		!/^\d+$/.test(rawPort) ||
		!Number.isInteger(port) ||
		port < 1 ||
		port > 65535
	) {
		invalid("ANISHELF_PORT must be an integer between 1 and 65535.");
	}
	const isSystemService =
		systemService(env) ||
		(process.platform === "linux" && process.getuid?.() === 0);
	const dataDir =
		env.ANISHELF_DATA_DIR === undefined
			? isSystemService
				? "/var/lib/anishelf"
				: defaultDataDir()
			: absolutePath(env.ANISHELF_DATA_DIR, "ANISHELF_DATA_DIR");
	const level = env.ANISHELF_LOG_LEVEL ?? deploymentDefaults.logLevel;
	if (!(logLevels as readonly string[]).includes(level)) {
		invalid(`ANISHELF_LOG_LEVEL must be one of: ${logLevels.join(", ")}.`);
	}
	const destination =
		env.ANISHELF_LOG_DESTINATION ?? deploymentDefaults.logDestination;
	let logging: LoggingConfig;
	if (destination === "stdout") {
		if (env.ANISHELF_LOG_PATH !== undefined)
			invalid(
				"ANISHELF_LOG_PATH requires ANISHELF_LOG_DESTINATION=file or both.",
			);
		for (const name of [
			"ANISHELF_LOG_MAX_SIZE_BYTES",
			"ANISHELF_LOG_MAX_FILES",
			"ANISHELF_LOG_ROTATE_INTERVAL",
		]) {
			if (env[name] !== undefined) invalid(`${name} requires file logging.`);
		}
		logging = { level: level as LogLevel, destination };
	} else if (destination === "file" || destination === "both") {
		const interval =
			env.ANISHELF_LOG_ROTATE_INTERVAL ?? deploymentDefaults.logRotateInterval;
		if (interval !== "1h" && interval !== "1d")
			invalid("ANISHELF_LOG_ROTATE_INTERVAL must be '1h' or '1d'.");
		logging = {
			level: level as LogLevel,
			destination,
			path:
				env.ANISHELF_LOG_PATH === undefined
					? isSystemService
						? "/var/log/anishelf/anishelf.log"
						: join(userLogDir("anishelf", false), "anishelf.log")
					: absolutePath(env.ANISHELF_LOG_PATH, "ANISHELF_LOG_PATH"),
			rotation: {
				maxSizeBytes: positiveInteger(
					env.ANISHELF_LOG_MAX_SIZE_BYTES,
					deploymentDefaults.logMaxSizeBytes,
					"ANISHELF_LOG_MAX_SIZE_BYTES",
				),
				maxFiles: positiveInteger(
					env.ANISHELF_LOG_MAX_FILES,
					deploymentDefaults.logMaxFiles,
					"ANISHELF_LOG_MAX_FILES",
				),
				interval,
			},
		};
	} else {
		invalid("ANISHELF_LOG_DESTINATION must be 'stdout', 'file', or 'both'.");
	}
	const resourceInitializers = initialRoots(env);
	const apiUrl = serviceUrl(env, "ANISHELF_QBITTORRENT_API_URL");
	const jikanBaseUrl = serviceUrl(env, "ANISHELF_JIKAN_BASE_URL")?.slice(0, -1);
	const mediaTools = {
		ffmpegPath:
			env.ANISHELF_FFMPEG_PATH === undefined
				? deploymentDefaults.ffmpeg
				: absolutePath(env.ANISHELF_FFMPEG_PATH, "ANISHELF_FFMPEG_PATH"),
		ffprobePath:
			env.ANISHELF_FFPROBE_PATH === undefined
				? deploymentDefaults.ffprobe
				: absolutePath(env.ANISHELF_FFPROBE_PATH, "ANISHELF_FFPROBE_PATH"),
	};
	return {
		host,
		port,
		...(!env.ANISHELF_PUBLIC_ORIGIN
			? {}
			: {
					publicOrigin: parseHttpOrigin(
						env.ANISHELF_PUBLIC_ORIGIN,
						"ANISHELF_PUBLIC_ORIGIN",
					),
				}),
		...(env.ANISHELF_TRUSTED_PROXIES === undefined
			? {}
			: { trustedProxies: trustedProxies(env.ANISHELF_TRUSTED_PROXIES) }),
		allowedHosts: allowedHosts(env.ANISHELF_ALLOWED_HOSTS ?? ""),
		...resolveStorageLayout(
			dataDir,
			env.ANISHELF_CACHE_DIR === undefined
				? undefined
				: absolutePath(env.ANISHELF_CACHE_DIR, "ANISHELF_CACHE_DIR"),
			isSystemService,
		),
		...(resourceInitializers === undefined
			? {}
			: { initialResourceRoots: resourceInitializers }),
		...(jikanBaseUrl ? { jikanBaseUrl } : {}),
		...(apiUrl === undefined ? {} : { qbittorrentApiUrl: apiUrl }),
		...(env.ANISHELF_BUNDLED_QBITTORRENT_CONNECTION_FILE === undefined
			? {}
			: {
					bundledQbittorrentConnectionFile: absolutePath(
						env.ANISHELF_BUNDLED_QBITTORRENT_CONNECTION_FILE,
						"ANISHELF_BUNDLED_QBITTORRENT_CONNECTION_FILE",
					),
				}),
		...(env.ANISHELF_BUNDLED_JACKETT_CONFIG_FILE === undefined
			? {}
			: {
					bundledJackettConfigFile: absolutePath(
						env.ANISHELF_BUNDLED_JACKETT_CONFIG_FILE,
						"ANISHELF_BUNDLED_JACKETT_CONFIG_FILE",
					),
				}),
		logging,
		mediaTools,
		...(env.ANISHELF_FRONTEND_DIR === undefined
			? {}
			: {
					frontendDir: absolutePath(
						env.ANISHELF_FRONTEND_DIR,
						"ANISHELF_FRONTEND_DIR",
					),
				}),
	};
}

/** Prepare the writable data directory after validating all startup options. */
export async function loadDeploymentConfig(
	env: Environment = process.env,
): Promise<DeploymentConfig> {
	const config = parseDeploymentConfig(env);
	await validateCacheSeparation(config.cacheDir, [
		config.dataDir,
		...(config.logging.destination === "stdout" ? [] : [config.logging.path]),
	]);
	try {
		await mkdir(config.dataDir, {
			recursive: true,
			mode: storageRules.directoryMode,
		});
		if (!(await stat(config.dataDir)).isDirectory())
			throw new Error("Not a directory");
		await access(config.dataDir, constants.W_OK);
	} catch (cause) {
		invalid(
			`Cannot prepare writable dataDir at ${config.dataDir}. Check the directory and permissions.`,
			cause,
		);
	}
	return config;
}
