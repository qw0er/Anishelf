import { Toggle as TogglePrimitive } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { cn } from "../../lib/utils.js";

export function Toggle({ className, ...props }: TogglePrimitive.Props) {
	return (
		<TogglePrimitive
			className={cn(
				"cursor-pointer focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-45",
				className,
			)}
			{...props}
		/>
	);
}

export function SingleToggleGroup<T extends string>({
	value,
	options,
	onChange,
	className,
	itemClassName,
	label,
	disabled,
}: {
	value: T;
	options: readonly { value: T; label: string }[];
	onChange(value: T): void;
	className?: string;
	itemClassName?: string;
	label?: string;
	disabled?: boolean;
}) {
	return (
		<ToggleGroup
			value={[value]}
			onValueChange={([next]) => {
				if (next !== undefined) onChange(next);
			}}
			aria-label={label}
			className={className ?? "segmented-control"}
			disabled={disabled}
		>
			{options.map((option) => (
				<Toggle
					key={option.value}
					value={option.value}
					className={
						itemClassName ?? "segmented-item data-pressed:segmented-item-active"
					}
				>
					{option.label}
				</Toggle>
			))}
		</ToggleGroup>
	);
}
