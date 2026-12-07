import { Search } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/utils.js";
import { Input } from "./input.js";

export function SearchInputGroup({
	className,
	action,
	...props
}: Omit<ComponentProps<typeof Input>, "className"> & {
	className?: string;
	action?: ReactNode;
}) {
	return (
		<div
			className={cn(
				"form-control flex h-11 min-h-11 items-center gap-2 has-[:focus-visible]:border-ring has-[:focus-visible]:bg-card has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/25 md:h-9 md:min-h-9",
				className,
			)}
		>
			<Search
				size={16}
				className="pointer-events-none shrink-0 text-muted-foreground"
				aria-hidden="true"
			/>
			<Input
				type="search"
				className="h-full min-h-0! flex-1 rounded-none border-0 bg-transparent p-0 focus-visible:bg-transparent focus-visible:ring-0"
				{...props}
			/>
			{action}
		</div>
	);
}
