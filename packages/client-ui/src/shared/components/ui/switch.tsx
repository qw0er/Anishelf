import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "cn";

export function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
	return (
		<SwitchPrimitive.Root
			nativeButton
			render={<button type="button" />}
			data-slot="switch"
			className={cn(
				"group relative inline-flex h-[26px] w-11 shrink-0 items-center rounded-full border border-border-strong bg-secondary p-[2px] outline-none transition-colors after:absolute after:inset-x-0 after:-inset-y-2.5 after:content-[''] focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-checked:border-transparent data-checked:bg-primary motion-reduce:transition-none",
				className,
			)}
			{...props}
		>
			<SwitchPrimitive.Thumb
				data-slot="switch-thumb"
				className="size-5 rounded-full bg-white shadow-sm transition-transform group-data-checked:translate-x-[18px] motion-reduce:transition-none"
			/>
		</SwitchPrimitive.Root>
	);
}
