import { type Static, Type } from "typebox";
import { Check } from "typebox/value";
import { DomainError } from "../../shared/errors.js";

const value = Type.String({ minLength: 1, maxLength: 3000, pattern: "^\\S+$" });
const grant = Type.Object({
	clientId: value,
	redirectUri: value,
	code: value,
	verifier: Type.String({ pattern: "^[a-zA-Z0-9._~-]{43,128}$" }),
});
const token = Type.Object({
	access_token: value,
	refresh_token: value,
	expires_in: Type.Integer({ minimum: 1 }),
});
const saved = Type.Object({
	clientId: value,
	access: value,
	refresh: value,
	expiresAt: Type.Number(),
});
function invalid() {
	return new DomainError(
		"TRACKING_AUTHORIZATION_REQUIRED",
		"Reconnect MyAnimeList.",
	);
}
export function credential(raw: string): Static<typeof saved> {
	try {
		const data: unknown = JSON.parse(raw);
		if (Check(saved, data)) return data;
	} catch {
		throw invalid();
	}
	throw invalid();
}
async function issue(
	clientId: string,
	params: Record<string, string>,
	signal: AbortSignal,
) {
	try {
		const response = await fetch("https://myanimelist.net/v1/oauth2/token", {
			method: "POST",
			redirect: "error",
			signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
			body: new URLSearchParams({ client_id: clientId, ...params }),
		});
		if (response.status === 400 || response.status === 401) throw invalid();
		if (response.status === 429)
			throw new DomainError(
				"TRACKING_RATE_LIMITED",
				"MyAnimeList rate limit reached.",
			);
		if (response.ok) {
			const result: unknown = await response.json();
			if (Check(token, result)) {
				const raw = JSON.stringify({
					clientId,
					access: result.access_token,
					refresh: result.refresh_token,
					expiresAt: Date.now() + result.expires_in * 1000,
				});
				if (raw.length <= 8192) return raw;
			}
		}
	} catch (error) {
		signal.throwIfAborted();
		if (error instanceof DomainError) throw error;
	}
	throw new DomainError(
		"TRACKING_UNAVAILABLE",
		"MyAnimeList token request failed.",
	);
}
export async function exchange(raw: string, signal: AbortSignal) {
	let input: unknown;
	try {
		input = JSON.parse(raw);
	} catch {
		throw invalid();
	}
	if (!Check(grant, input)) throw invalid();
	return issue(
		input.clientId,
		{
			grant_type: "authorization_code",
			code: input.code,
			code_verifier: input.verifier,
			redirect_uri: input.redirectUri,
		},
		signal,
	);
}
export async function refresh(raw: string, signal: AbortSignal) {
	const current = credential(raw);
	if (current.expiresAt > Date.now() + 120000) return raw;
	return issue(
		current.clientId,
		{ grant_type: "refresh_token", refresh_token: current.refresh },
		signal,
	);
}
