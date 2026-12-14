type MetadataFailureCode =
	| "invalid-request"
	| "not-found"
	| "unavailable"
	| "rate-limited"
	| "invalid-response"
	| "busy"
	| "storage-unavailable";
export interface MetadataFailure {
	code: MetadataFailureCode;
	message: string;
	retryAt: number | null;
}
export class MetadataError extends Error {
	constructor(
		readonly failure: MetadataFailure,
		options?: ErrorOptions,
	) {
		super(failure.message, options);
		this.name = "MetadataError";
	}
}
