import { useState } from "react";
import { useTranslation } from "react-i18next";
import { getClientRuntime } from "../../shared/api/connection.js";
import { ActionButton } from "../../shared/components/ui/action-button.js";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "../../shared/components/ui/card.js";
import { FieldError } from "../../shared/components/ui/field.js";
import { FieldHelp } from "../../shared/components/ui/field-help.js";
import { Input } from "../../shared/components/ui/input.js";
export function SecuritySettings() {
	const { t } = useTranslation();
	const { authentication } = getClientRuntime();
	const changePassword = authentication.changePassword;
	const [currentPassword, setCurrent] = useState("");
	const [password, setPassword] = useState("");
	const [confirmation, setConfirmation] = useState("");
	const [error, setError] = useState("");
	const [pending, setPending] = useState(false);
	const leave = async () => {
		getClientRuntime().restartSession("/login");
	};
	return (
		<Card className="settings-section lg:grid">
			<CardHeader>
				<div className="flex items-center gap-1">
					<CardTitle>{t("auth.security.title")}</CardTitle>
					<FieldHelp
						label={t("auth.security.linksHelpLabel")}
						help={t("auth.security.linksHelp")}
					/>
				</div>
				<CardDescription>{t("auth.security.description")}</CardDescription>
			</CardHeader>
			<CardContent className="space-y-4">
				{changePassword && (
					<form
						id="security-password-form"
						className="grid gap-3 sm:grid-cols-2"
						onSubmit={async (event) => {
							event.preventDefault();
							if (!changePassword) return;
							setError("");
							const nextPassword = password.trim();
							if (nextPassword !== confirmation.trim()) {
								setError(t("auth.security.passwordsDoNotMatch"));
								return;
							}
							if ([...nextPassword].length < 8) {
								setError(t("auth.security.passwordTooShort"));
								return;
							}
							setPending(true);
							try {
								await changePassword(currentPassword.trim(), nextPassword);
								await leave();
							} catch (error) {
								setError(
									error instanceof Error
										? error.message
										: t("auth.security.changeFailed"),
								);
								setPending(false);
							}
						}}
					>
						<label
							htmlFor="current-password"
							className="block space-y-2 sm:col-span-2"
						>
							<span>{t("auth.security.currentPassword")}</span>
							<Input
								id="current-password"
								type="password"
								autoComplete="current-password"
								required
								value={currentPassword}
								onChange={(event) => setCurrent(event.target.value)}
								disabled={pending}
							/>
						</label>
						<div className="space-y-2">
							<div className="field-heading">
								<label htmlFor="new-password" className="field-label">
									{t("auth.security.newPassword")}
								</label>
								<FieldHelp
									label={t("auth.security.passwordHelpLabel")}
									help={t("auth.security.passwordHelp")}
								/>
							</div>
							<Input
								id="new-password"
								type="password"
								autoComplete="new-password"
								required
								value={password}
								onChange={(event) => setPassword(event.target.value)}
								disabled={pending}
							/>
						</div>
						<div className="space-y-2">
							<div className="field-heading">
								<label htmlFor="confirm-password" className="field-label">
									{t("auth.security.confirmPassword")}
								</label>
							</div>
							<Input
								id="confirm-password"
								aria-invalid={Boolean(error) || undefined}
								aria-describedby={error ? "security-password-error" : undefined}
								type="password"
								autoComplete="new-password"
								required
								value={confirmation}
								onChange={(event) => setConfirmation(event.target.value)}
								disabled={pending}
							/>
						</div>
						<FieldError id="security-password-error" className="sm:col-span-2">
							{error}
						</FieldError>
					</form>
				)}
				<div className="action-row w-full">
					{changePassword && (
						<ActionButton
							variant={
								currentPassword.trim() && password.trim() && confirmation.trim()
									? "default"
									: "secondary"
							}
							label={t("auth.security.changePassword")}
							shortLabel={t("auth.security.changePassword")}
							type="submit"
							form="security-password-form"
							aria-busy={pending}
							disabled={pending}
						/>
					)}
					<ActionButton
						label={t("auth.security.signOut")}
						shortLabel={t("auth.security.signOut")}
						variant="ghost"
						className="text-destructive hover:bg-destructive-soft hover:text-destructive sm:ml-auto"
						disabled={pending}
						onClick={async () => {
							setPending(true);
							try {
								await authentication.signOut();
								await leave();
							} catch (error) {
								setError(
									error instanceof Error
										? error.message
										: t("auth.security.signOutFailed"),
								);
								setPending(false);
							}
						}}
					/>
				</div>
				{!changePassword && <FieldError>{error}</FieldError>}
			</CardContent>
		</Card>
	);
}
