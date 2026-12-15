import ipaddr from "ipaddr.js";
import { SourceError } from "./model.js";
export function isPublicAddress(address: string): boolean {
	try {
		return ipaddr.process(address).range() === "unicast";
	} catch {
		return false;
	}
}
export function publicSourceUrl(input: string): string {
	try {
		if (!input || input.length > 4096 || /[\s\\]/.test(input))
			throw new Error();
		const url = new URL(input);
		const hostname = url.hostname.replace(/^\[|\]$/g, "");
		if (
			!["http:", "https:"].includes(url.protocol) ||
			url.username ||
			url.password ||
			url.hash ||
			(ipaddr.isValid(hostname) && !isPublicAddress(hostname)) ||
			(!hostname.includes(".") && !ipaddr.isValid(hostname)) ||
			/\.(?:local|localhost|internal)$/i.test(hostname) ||
			url.href.length > 4096
		)
			throw new Error();
		return url.href;
	} catch {
		throw new SourceError("invalid_url");
	}
}
