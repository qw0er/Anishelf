import { Check, Copy, ExternalLink } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { getClientRuntime } from "../../../shared/api/connection.js";
import { ActionLink } from "../../../shared/components/ui/action-button.js";
import { Button } from "../../../shared/components/ui/button.js";
import { FieldHelp } from "../../../shared/components/ui/field-help.js";
import { Input } from "../../../shared/components/ui/input.js";

import {
	NativeSelect,
	NativeSelectOption,
} from "../../../shared/components/ui/native-select.js";

const pages = "https://qw0er.github.io/Anishelf/mal-callback.html";
const loopback = ["localhost", "127.0.0.1", "[::1]"];
export function automaticCallback(
	desktop: boolean,
	origin: string,
	channel: boolean,
) {
	if (desktop) return "http://127.0.0.1:38471/mal-callback.html";
	const url = URL.parse(origin);
	if (
		!channel ||
		!url ||
		!(
			url.protocol === "https:" ||
			(url.protocol === "http:" && loopback.includes(url.hostname))
		)
	)
		return null;
	return new URL("/mal-callback.html", url).href;
}
function nonce() {
	return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");
}
interface Attempt {
	state: string;
	verifier: string;
	clientId: string;
	redirectUri: string;
	expires: number;
}
export function MalAuthorization({
	registration,
	busy,
	connect,
}: {
	registration: string;
	busy: boolean;
	connect: (credential: string) => void;
}) {
	const { t } = useTranslation();
	const { platform } = getClientRuntime();
	const callback = automaticCallback(
		Boolean(platform.authorizeMal),
		window.location.origin,
		typeof BroadcastChannel !== "undefined",
	);
	const [mode, setMode] = useState(callback ? "auto" : "pages");
	const [custom, setRedirect] = useState("");
	const redirectUri = { auto: callback, pages, custom }[mode] ?? "";
	const manual = redirectUri !== callback;
	const [copied, setCopied] = useState(false);
	const [clientId, setClientId] = useState("");
	const [waiting, setWaiting] = useState(false);
	const [failed, setFailed] = useState(false);
	const [result, setResult] = useState("");
	const attempt = useRef<Attempt | null>(null);
	function reset(error: boolean) {
		attempt.current = null;
		setResult("");
		setWaiting(false);
		setFailed(error);
	}
	function finish(raw: string, manual = false) {
		const current = attempt.current;
		if (!current) return;
		const params = new URLSearchParams(raw.trim());
		if (params.get("state") !== current.state) {
			if (manual) setFailed(true);
			return;
		}
		const code = params.get("code");
		if (!code || params.has("error") || current.expires <= Date.now()) {
			reset(true);
			return;
		}
		reset(false);
		connect(
			JSON.stringify({
				clientId: current.clientId,
				redirectUri: current.redirectUri,
				verifier: current.verifier,
				code,
			}),
		);
	}
	const receive = useEffectEvent(finish);
	const expire = useEffectEvent(() => reset(true));
	useEffect(() => {
		if (!waiting) return;
		const state = attempt.current?.state;
		const channel =
			manual || typeof BroadcastChannel === "undefined"
				? null
				: new BroadcastChannel("anishelf-mal");
		if (channel)
			channel.onmessage = (event) => {
				if (typeof event.data === "string") receive(event.data);
			};
		const timer = setTimeout(
			() => expire(),
			Math.max(0, (attempt.current?.expires ?? 0) - Date.now()),
		);
		return () => {
			if (state)
				void platform
					.cancelMal?.(state)
					.catch(() => console.warn("tracking.callback_cleanup_failed"));
			channel?.close();
			clearTimeout(timer);
		};
	}, [waiting, platform, manual]);
	useEffect(
		() => () => {
			attempt.current = null;
		},
		[],
	);
	function begin() {
		const redirect = URL.parse(redirectUri);
		if (
			!redirect ||
			redirect.search ||
			redirect.hash ||
			redirect.username ||
			redirect.password ||
			(redirect.protocol !== "https:" &&
				!(
					redirect.protocol === "http:" && loopback.includes(redirect.hostname)
				))
		) {
			setFailed(true);
			return;
		}
		const state = nonce();
		const verifier = nonce();
		attempt.current = {
			state,
			verifier,
			redirectUri,
			clientId: clientId.trim(),
			expires: Date.now() + 300000,
		};
		setFailed(false);
		setWaiting(true);
		console.info("tracking.mal_authorization_started", { mode });
		const url = new URL("https://myanimelist.net/v1/oauth2/authorize");
		url.search = new URLSearchParams({
			response_type: "code",
			client_id: clientId.trim(),
			redirect_uri: redirectUri,
			code_challenge: verifier,
			code_challenge_method: "plain",
			state,
		}).toString();
		if (platform.authorizeMal && redirectUri === callback) {
			void platform
				.authorizeMal(url.href)
				.then((raw) => finish(raw))
				.catch(() => {
					if (attempt.current?.state === state) reset(true);
				});
		} else platform.openExternal(url.href);
	}
	return (
		<div className="space-y-3 text-sm">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<span className="font-medium">{t("trackingAccount.malSetup")}</span>
				<ActionLink
					icon={ExternalLink}
					variant="outline"
					href={registration}
					target="_blank"
					rel="noreferrer"
					label={t("trackingAccount.malRegister")}
				/>
			</div>
			<p className="text-muted-foreground">{t("trackingAccount.malHelp")}</p>
			<div className="space-y-1">
				<div className="flex items-center gap-1">
					<label htmlFor="mal-redirect" className="font-medium">
						App Redirect URL
					</label>
					<FieldHelp
						label={t("trackingAccount.malRedirectHelp")}
						help={t("trackingAccount.malRedirectHint")}
					/>
				</div>
				<div className="flex items-center gap-2">
					<Input
						id="mal-redirect"
						className="min-w-0 flex-1"
						type="url"
						readOnly
						value={redirectUri}
					/>
					<Button
						size="icon"
						className="shrink-0"
						aria-label={
							copied ? t("trackingAccount.malCopied") : t("actions.copy")
						}
						title={copied ? t("trackingAccount.malCopied") : t("actions.copy")}
						variant="outline"
						type="button"
						disabled={!redirectUri}
						onClick={async () => {
							try {
								await platform.copyText(redirectUri);
								setCopied(true);
							} catch {
								document.getElementById("mal-redirect")?.focus();
							}
						}}
					>
						{copied ? (
							<Check aria-hidden="true" />
						) : (
							<Copy aria-hidden="true" />
						)}
					</Button>
				</div>
			</div>
			{redirectUri === pages && (
				<p className="text-muted-foreground">
					{t("trackingAccount.malPagesHint")}
				</p>
			)}
			<details className="space-y-2">
				<summary className="cursor-pointer font-medium">
					{t("trackingAccount.malAdvanced")}
				</summary>
				<NativeSelect
					aria-label={t("trackingAccount.malMode")}
					disabled={busy || waiting}
					value={mode}
					onChange={(event) => {
						setMode(event.target.value);
						setCopied(false);
						setFailed(false);
					}}
				>
					{callback && (
						<NativeSelectOption value="auto">
							{t("trackingAccount.malAuto")}
						</NativeSelectOption>
					)}
					<NativeSelectOption value="pages">
						{t("trackingAccount.malPages")}
					</NativeSelectOption>
					<NativeSelectOption value="custom">
						{t("trackingAccount.malCustom")}
					</NativeSelectOption>
				</NativeSelect>
				{mode === "custom" && (
					<Input
						type="url"
						aria-label={t("trackingAccount.malCustom")}
						placeholder="https://example.org/mal-callback.html"
						value={custom}
						disabled={busy || waiting}
						onChange={(event) => {
							setCopied(false);
							setRedirect(event.target.value.trim());
						}}
					/>
				)}
			</details>
			<label htmlFor="mal-client" className="block space-y-1 font-medium">
				Client ID
				<Input
					id="mal-client"
					type="password"
					autoComplete="off"
					value={clientId}
					maxLength={256}
					onChange={(event) => setClientId(event.target.value)}
					disabled={busy || waiting}
				/>
			</label>
			{waiting ? (
				<>
					<label htmlFor="mal-result" className="block space-y-1">
						{manual
							? t("trackingAccount.malPaste")
							: t("trackingAccount.malResult")}
						<Input
							id="mal-result"
							type="password"
							autoComplete="off"
							value={result}
							onChange={(event) => setResult(event.target.value)}
						/>
					</label>
					<div className="action-row">
						<Button
							type="button"
							disabled={!result.trim() || busy}
							onClick={() => finish(result, true)}
						>
							{t("trackingAccount.connect", { provider: "MyAnimeList" })}
						</Button>
						<Button
							type="button"
							variant="outline"
							onClick={() => reset(false)}
						>
							{t("actions.cancel")}
						</Button>
					</div>
				</>
			) : (
				<Button
					type="button"
					disabled={busy || !clientId.trim() || !redirectUri}
					onClick={begin}
				>
					{t("trackingAccount.authorize", { provider: "MyAnimeList" })}
				</Button>
			)}
			{failed && <p role="alert">{t("trackingAccount.malFailed")}</p>}
		</div>
	);
}
