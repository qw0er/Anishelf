import { DomainError } from "../../shared/errors.js";

export function isLocalCatalogUnavailable(error: unknown): boolean {
	return (
		error instanceof DomainError &&
		[
			"RESOURCE_ROOT_NOT_CONFIGURED",
			"RESOURCE_ROOT_UNAVAILABLE",
			"CATALOG_UNAVAILABLE",
		].includes(error.code)
	);
}
