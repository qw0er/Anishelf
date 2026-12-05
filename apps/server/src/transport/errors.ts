import type { ApiErrorResponse } from "@anishelf/contracts/http";
import { MetadataError } from "../modules/anime/public.js";
import { DomainError, type ErrorCode } from "../shared/errors.js";

const domainErrors: Record<ErrorCode, { status: number; message: string }> = {
	RESOURCE_CONFLICT: {
		status: 409,
		message:
			"The resource changed, the destination exists, or the move crosses filesystems. Refresh Files and try again.",
	},
	RESOURCE_WRITE_FAILED: {
		status: 403,
		message:
			"The operation could not finish. Refresh Files and check media write permissions on the server.",
	},
	NETWORK_ORIGIN_REJECTED: {
		status: 403,
		message:
			"The request origin does not match the access address. Check the URL and trusted proxy configuration.",
	},
	NETWORK_HOST_REJECTED: {
		status: 400,
		message: "This hostname is not allowed. Check ANISHELF_ALLOWED_HOSTS.",
	},
	UPDATE_CHECK_FAILED: {
		status: 502,
		message: "Could not check GitHub for updates. Try again later.",
	},
	ACQUISITION_CONFLICT: {
		status: 409,
		message:
			"The qBittorrent configuration changed. Reload settings and try again.",
	},
	ACQUISITION_UNAVAILABLE: {
		status: 503,
		message:
			"The qBittorrent configuration or connection test is unavailable. Retry shortly.",
	},
	TRACKING_AUTHORIZATION_REQUIRED: {
		status: 409,
		message:
			"AniList authorization is invalid or expired. Reconnect your account.",
	},
	TRACKING_UNAVAILABLE: {
		status: 503,
		message: "AniList account service is unavailable. Retry later.",
	},
	TRACKING_RATE_LIMITED: {
		status: 429,
		message: "AniList rate limit reached. Wait and try again.",
	},
	TRACKING_CONFLICT: {
		status: 409,
		message:
			"The AniList connection or preview changed. Refresh and try again.",
	},
	AUTH_RATE_LIMITED: {
		status: 429,
		message: "Too many sign-in attempts. Please wait and try again.",
	},
	AUTH_REQUIRED: {
		status: 401,
		message: "Sign in with the correct password to continue.",
	},
	CATALOG_UNAVAILABLE: {
		status: 503,
		message:
			"Anime catalog is unavailable. Retry shortly; original files remain accessible.",
	},
	CATALOG_NOT_FOUND: {
		status: 404,
		message:
			"The requested work, episode or review item was not found in the active resource root.",
	},
	CATALOG_CONFLICT: {
		status: 409,
		message:
			"Catalog decisions or source versions changed, or explicit replacement is required. Reopen review and create a new preview.",
	},
	METADATA_UNAVAILABLE: {
		status: 503,
		message:
			"Metadata is unavailable. Retry shortly; cached data and local playback remain usable.",
	},
	METADATA_NOT_FOUND: {
		status: 404,
		message: "Requested metadata or cached artwork was not found.",
	},
	METADATA_INVALID_RESPONSE: {
		status: 502,
		message: "Metadata provider returned an invalid response. Retry later.",
	},
	METADATA_RATE_LIMITED: {
		status: 429,
		message: "Metadata provider rate limit reached. Retry later.",
	},
	MEDIA_PLANNING_UNAVAILABLE: {
		status: 503,
		message: "Media planning is unavailable. Retry shortly.",
	},
	PREPARATION_UNAVAILABLE: {
		status: 503,
		message: "Media preparation is unavailable.",
	},
	PREPARATION_BUSY: {
		status: 409,
		message:
			"The preparation queue is full or the prepared media is in use. Retry shortly.",
	},
	PREPARATION_STORAGE_FULL: {
		status: 507,
		message: "Insufficient disk storage for media preparation.",
	},
	MEDIA_INSPECTION_UNAVAILABLE: {
		status: 503,
		message: "Media inspection is unavailable or busy. Retry shortly.",
	},
	SUBTITLE_UNSUPPORTED: {
		status: 422,
		message: "This subtitle track is not supported.",
	},
	SUBTITLE_PREPARATION_UNAVAILABLE: {
		status: 503,
		message: "Subtitle preparation is unavailable.",
	},
	SUBTITLE_TOO_LARGE: {
		status: 413,
		message: "The subtitle exceeds the configured size limit.",
	},
	SUBTITLE_INVALID_ENCODING: {
		status: 422,
		message: "Save the subtitle as UTF-8 or UTF-16 with a byte-order mark.",
	},
	PLAYBACK_CONFLICT: {
		status: 409,
		message: "The playback session or source changed. Reopen playback.",
	},
	PLAYBACK_UNAVAILABLE: {
		status: 503,
		message: "Playback persistence is unavailable.",
	},
	PLAYBACK_PERSISTENCE_FAILED: {
		status: 500,
		message: "Playback progress could not be loaded or saved. Retry.",
	},
	CONFIG_INVALID: {
		status: 400,
		message:
			"Use an absolute resource directory separate from the application data directory.",
	},
	PROFILE_FILE_CHANGED: {
		status: 409,
		message:
			"The YAML file changed on disk. Open the current file before applying your edits.",
	},
	PROFILE_FILE_UNREADABLE: {
		status: 422,
		message:
			"The YAML file could not be read. Check that it is a regular UTF-8 file up to 1 MiB and that the server can read it.",
	},
	CONFIG_WRITE_FAILED: { status: 500, message: "Settings could not be saved." },
	SETTINGS_BUSY: {
		status: 409,
		message:
			"Wait for the current scan or settings save to finish and try again.",
	},
	RESOURCE_ROOT_NOT_CONFIGURED: {
		status: 409,
		message: "Set a resource directory before scanning the library.",
	},
	RESOURCE_ROOT_UNAVAILABLE: {
		status: 503,
		message: "The resource directory is unavailable.",
	},
	RESOURCE_NOT_FOUND: { status: 404, message: "The resource was not found." },
	RESOURCE_MISSING: {
		status: 404,
		message: "This file is no longer available. Scan the library again.",
	},
	RESOURCE_UNREADABLE: {
		status: 403,
		message: "The resource is not readable.",
	},
	RESOURCE_ACCESS_DENIED: {
		status: 403,
		message: "Access to this resource is denied.",
	},
	SCAN_FAILED: { status: 500, message: "The library scan failed." },
	INVALID_REQUEST: { status: 400, message: "The request is invalid." },
	REQUEST_FORBIDDEN: { status: 403, message: "This request is not allowed." },
	ROUTE_NOT_FOUND: {
		status: 404,
		message: "The requested endpoint was not found.",
	},
	INTERNAL_ERROR: {
		status: 500,
		message: "An unexpected server error occurred.",
	},
};

export function apiError(code: ErrorCode, requestId: string): ApiErrorResponse {
	return { error: { code, message: domainErrors[code].message, requestId } };
}

export function classifyHttpError(error: unknown): {
	code: ErrorCode;
	status: number;
	retryAt?: number;
} {
	if (error instanceof MetadataError) {
		const code: ErrorCode =
			error.failure.code === "invalid-request"
				? "INVALID_REQUEST"
				: error.failure.code === "not-found"
					? "METADATA_NOT_FOUND"
					: error.failure.code === "invalid-response"
						? "METADATA_INVALID_RESPONSE"
						: error.failure.code === "rate-limited"
							? "METADATA_RATE_LIMITED"
							: "METADATA_UNAVAILABLE";
		return {
			code,
			status: domainErrors[code].status,
			...(error.failure.retryAt === null
				? {}
				: { retryAt: error.failure.retryAt }),
		};
	}
	if (error instanceof DomainError)
		return { code: error.code, status: domainErrors[error.code].status };
	const status =
		typeof error === "object" && error !== null && "statusCode" in error
			? error.statusCode
			: undefined;
	if (typeof status === "number" && status >= 400 && status < 500) {
		return {
			code: status === 429 ? "AUTH_RATE_LIMITED" : "INVALID_REQUEST",
			status,
		};
	}
	return { code: "INTERNAL_ERROR", status: 500 };
}
