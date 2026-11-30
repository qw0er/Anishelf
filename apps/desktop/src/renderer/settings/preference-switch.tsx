import { FieldError, Switch } from "@anishelf/client-ui";
import { useState } from "react";

export function PreferenceSwitch({
	id,
	label,
	describedBy,
	checked,
	disabled = false,
	save,
	saveError,
}: {
	id: string;
	label: string;
	describedBy?: string;
	checked: boolean;
	disabled?: boolean;
	save(checked: boolean): Promise<void>;
	saveError: string;
}) {
	const [pending, setPending] = useState(false);
	const [failed, setFailed] = useState(false);

	async function change(next: boolean) {
		setPending(true);
		setFailed(false);
		try {
			await save(next);
		} catch {
			setFailed(true);
		} finally {
			setPending(false);
		}
	}

	return (
		<div>
			<div className="flex min-h-11 items-center justify-between gap-4">
				<label htmlFor={id} className="field-label flex-1 py-2">
					{label}
				</label>
				<Switch
					id={id}
					checked={checked}
					disabled={disabled || pending}
					aria-busy={pending}
					aria-describedby={describedBy}
					onCheckedChange={(next) => void change(next)}
				/>
			</div>
			{failed && <FieldError>{saveError}</FieldError>}
		</div>
	);
}
