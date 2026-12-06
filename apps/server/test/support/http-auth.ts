import { expect } from "vitest";
import type { HttpInstance } from "../../src/transport/instance.js";

export async function loginHeaders(
	app: HttpInstance,
	password: string | undefined,
	host: string,
) {
	const anonymous = { host };
	const session = await app.inject({
		url: "/api/auth/session",
		headers: anonymous,
	});
	expect(session.statusCode).toBe(200);
	const login = await app.inject({
		method: "POST",
		url: "/api/auth/login",
		headers: {
			...anonymous,
			cookie: session.cookies
				.map((cookie) => `${cookie.name}=${cookie.value}`)
				.join("; "),
			"x-csrf-token": session.json().csrfToken,
		},
		payload: { password },
	});
	expect(login.statusCode).toBe(200);
	const authenticated = {
		...anonymous,
		cookie: login.cookies
			.map((cookie) => `${cookie.name}=${cookie.value}`)
			.join("; "),
	};
	const mutationHeaders = {
		...authenticated,
		"x-csrf-token": login.json().csrfToken,
	};
	return { anonymous, authenticated, mutationHeaders };
}
