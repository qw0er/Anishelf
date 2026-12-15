export const identificationWorkflowDefaults = {
	maximumFiles: 500,
	automaticRetryMs: 5000,
	parserGroupSize: 50,
	maximumBatchQueries: 100,
	metadataTimeoutMs: 90_000,
} as const;
