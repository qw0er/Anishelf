import { maximumPasswordLength } from "@anishelf/contracts/defaults";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "../../shared/components/ui/input.js";

export function PasswordField(props: ComponentProps<typeof Input>) {
	const { t } = useTranslation();
	return (
		<label htmlFor={props.id} className="block space-y-2">
			<span className="field-label">{t("auth.login.password")}</span>
			<Input
				{...props}
				type="password"
				autoComplete="current-password"
				maxLength={maximumPasswordLength}
				required
			/>
		</label>
	);
}
