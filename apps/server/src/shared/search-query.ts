// The HTTP query length limit does not apply to provider-supplied titles.
export function isValidSearchQuery(query: string): boolean {
	return (
		query.length > 0 &&
		![...query].some((character) => character.charCodeAt(0) < 32)
	);
}
