import { Checkbox, FieldError } from "@anishelf/client-ui";
import { useState } from "react";

export function PreferenceCheckbox({
	id,
	label,
	description,
	checked,
	disabled = false,
	save,
	saveError,
}: {
	id: string;
	label: string;
	description?: string;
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

	const descriptionId = description ? `${id}-help` : undefined;
	return (
		<div className="space-y-2">
			<div className="flex items-center gap-2">
				<Checkbox
					id={id}
					checked={checked}
					disabled={disabled || pending}
					aria-busy={pending}
					aria-describedby={descriptionId}
					onCheckedChange={(next) => void change(next)}
				/>
				<label htmlFor={id} className="field-label">
					{label}
				</label>
			</div>
			{description && (
				<p id={descriptionId} className="supporting-text">
					{description}
				</p>
			)}
			{failed && <FieldError>{saveError}</FieldError>}
		</div>
	);
}
