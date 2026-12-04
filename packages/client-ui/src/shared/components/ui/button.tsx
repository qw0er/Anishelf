import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cn } from "../../lib/utils.js";

type Variant =
	| "default"
	| "accent-soft"
	| "danger-soft"
	| "destructive"
	| "secondary"
	| "outline"
	| "ghost";

type Size = "default" | "sm" | "icon";
const sizes: Record<Size, string> = {
	default: "h-9 px-4 [&_svg:not([class*='size-'])]:size-4",
	sm: "h-8 gap-1.5 px-3 text-xs [&_svg:not([class*='size-'])]:size-3.5",
	icon: "icon-control [&_svg:not([class*='size-'])]:size-4",
};
export function buttonStyles(
	variant: Variant = "default",
	className?: string,
	size: Size = "default",
) {
	return cn(
		"inline-flex touch-control items-center justify-center gap-2 [&>svg]:shrink-0 whitespace-nowrap rounded-[10px] text-sm font-medium transition-[background-color,border-color,color,opacity,transform] active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-45",
		sizes[size],
		variant === "default" &&
			"bg-primary font-semibold text-primary-foreground shadow-xs hover:bg-primary/90",
		variant === "accent-soft" &&
			"bg-primary-soft font-semibold text-primary hover:opacity-85",
		variant === "danger-soft" &&
			"bg-destructive-soft font-semibold text-destructive hover:opacity-85",
		variant === "destructive" &&
			"bg-destructive font-semibold text-white hover:bg-destructive/90",
		variant === "secondary" &&
			"bg-secondary font-medium text-secondary-foreground hover:bg-secondary/80",
		variant === "outline" &&
			"border border-border-strong bg-card text-foreground hover:bg-secondary",
		variant === "ghost" &&
			"text-muted-foreground hover:bg-accent hover:text-foreground",
		className,
	);
}

export function Button({
	variant = "default",
	size = "default",
	className,
	...props
}: ButtonPrimitive.Props & { variant?: Variant; size?: Size }) {
	return (
		<ButtonPrimitive
			data-slot="button"
			className={(state) =>
				buttonStyles(
					variant,
					typeof className === "function" ? className(state) : className,
					size,
				)
			}
			{...props}
		/>
	);
}
