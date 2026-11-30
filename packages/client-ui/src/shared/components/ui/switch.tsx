import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "cn";

export function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
	return (
		<SwitchPrimitive.Root
			nativeButton
			render={<button type="button" />}
			data-slot="switch"
			className={cn(
				"group relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-input bg-muted p-[3px] outline-none transition-colors after:absolute after:inset-x-0 after:-inset-y-2.5 after:content-[''] focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-checked:border-primary data-checked:bg-primary motion-reduce:transition-none",
				className,
			)}
			{...props}
		>
			<SwitchPrimitive.Thumb
				data-slot="switch-thumb"
				className="size-4 rounded-full bg-muted-foreground transition-transform group-data-checked:translate-x-5 group-data-checked:bg-primary-foreground motion-reduce:transition-none"
			/>
		</SwitchPrimitive.Root>
	);
}
