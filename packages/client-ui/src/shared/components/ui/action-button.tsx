import { type LucideIcon, RefreshCw } from "lucide-react";
import type { ComponentProps } from "react";
import { Button, buttonStyles } from "./button.js";
import { ExternalLink } from "./external-link.js";
import { Spinner } from "./spinner.js";
import { Tooltip } from "./tooltip.js";

/** Business actions retain visible labels, including in narrow toolbars. */
export function ActionButton({
	icon: Icon,
	label,
	shortLabel = label,
	className,
	...props
}: Omit<ComponentProps<typeof Button>, "children"> & {
	icon?: LucideIcon | undefined;
	label: string;
	shortLabel?: string;
}) {
	const busy = props["aria-busy"] === true || props["aria-busy"] === "true";
	return (
		<Tooltip content={label}>
			<Button
				{...props}
				aria-label={label}
				className={(state) =>
					`responsive-action ${typeof className === "function" ? className(state) : (className ?? "")}`
				}
			>
				{busy && Icon !== RefreshCw ? (
					<Spinner className={props.size === "sm" ? "size-3.5" : undefined} />
				) : Icon ? (
					<Icon
						className={`shrink-0 ${Icon === RefreshCw && busy ? "motion-safe:animate-spin" : ""}`}
						aria-hidden="true"
					/>
				) : null}
				<span className="responsive-action-label">{shortLabel}</span>
			</Button>
		</Tooltip>
	);
}

export function ActionLink({
	icon: Icon,
	label,
	shortLabel = label,
	href,
	target,
	variant = "ghost",
	className,
	...props
}: Omit<ComponentProps<"a">, "children"> & {
	icon?: LucideIcon | undefined;
	label: string;
	shortLabel?: string;
	href: string;
	variant?: "outline" | "ghost";
}) {
	const Anchor = target === "_blank" ? ExternalLink : "a";
	const trailingIcon = target === "_blank";
	return (
		<Tooltip content={label}>
			<Anchor
				target={target}
				{...props}
				href={href}
				aria-label={label}
				className={buttonStyles(
					variant,
					`responsive-action ${className ?? ""}`.trim(),
				)}
			>
				{Icon && !trailingIcon && (
					<Icon className="shrink-0" aria-hidden="true" />
				)}
				<span className="responsive-action-label">{shortLabel}</span>
				{Icon && trailingIcon && (
					<Icon className="size-3.5 shrink-0 opacity-75" aria-hidden="true" />
				)}
			</Anchor>
		</Tooltip>
	);
}
