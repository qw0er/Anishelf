const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

export function isDeviceToken(value: unknown): value is string {
	return typeof value === "string" && tokenPattern.test(value);
}
