import { Ellipsis } from "lucide-react";
import {
	createContext,
	createElement,
	type HTMLAttributes,
	type ReactNode,
	type Ref,
	useCallback,
	useContext,
	useEffect,
	useState,
} from "react";
import { Button } from "./button.js";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuTrigger,
} from "./dropdown-menu.js";
import { Tooltip } from "./tooltip.js";

interface MenuAnchor {
	getBoundingClientRect(): DOMRect;
	returnFocus: HTMLElement;
}

const RowMenuContext = createContext<{
	anchor: MenuAnchor | undefined;
	close(): void;
} | null>(null);

export function useHasRowMenuTarget() {
	return useContext(RowMenuContext) !== null;
}

/** Connect one row's right-click area to its ordinary dropdown menu. */
export function RowMenuTarget({
	as = "li",
	enabled = true,
	mouseOnly = false,
	...props
}: HTMLAttributes<HTMLElement> & {
	as?: "li" | "article";
	enabled?: boolean;
	mouseOnly?: boolean;
	ref?: Ref<HTMLElement> | undefined;
}) {
	const [anchor, setAnchor] = useState<MenuAnchor>();
	const close = useCallback(() => setAnchor(undefined), []);
	const handlers: HTMLAttributes<HTMLElement> = {
		onContextMenu(event) {
			props.onContextMenu?.(event);
			const row = event.currentTarget;
			if (event.defaultPrevented || preservesNativeMenu(row, event.target))
				return;
			if (
				mouseOnly &&
				(event.button !== 2 ||
					("pointerType" in event.nativeEvent &&
						event.nativeEvent.pointerType !== "mouse"))
			)
				return;
			event.preventDefault();
			const { clientX: x, clientY: y } = event;
			const active = row.ownerDocument.activeElement;
			setAnchor({
				getBoundingClientRect: () => new DOMRect(x, y),
				returnFocus:
					active instanceof HTMLElement && row.contains(active) ? active : row,
			});
		},
		onKeyDown(event) {
			props.onKeyDown?.(event);
			const target = event.target;
			if (
				mouseOnly ||
				event.defaultPrevented ||
				!(target instanceof HTMLElement) ||
				(event.key !== "ContextMenu" &&
					!(event.shiftKey && event.key === "F10")) ||
				preservesNativeMenu(event.currentTarget, target)
			)
				return;
			event.preventDefault();
			const { left: x, bottom: y } = target.getBoundingClientRect();
			setAnchor({
				getBoundingClientRect: () => new DOMRect(x, y),
				returnFocus: target,
			});
		},
	};
	return (
		<RowMenuContext.Provider value={enabled ? { anchor, close } : null}>
			{createElement(
				as,
				enabled
					? { ...props, ...handlers, tabIndex: props.tabIndex ?? -1 }
					: props,
			)}
		</RowMenuContext.Provider>
	);
}

function preservesNativeMenu(row: HTMLElement, target: EventTarget) {
	if (!(target instanceof Element) || !row.contains(target)) return true;
	if (
		target.closest(
			"input, textarea, [contenteditable]:not([contenteditable=false])",
		)
	)
		return true;
	const selection = row.ownerDocument.getSelection();
	return Boolean(
		selection && !selection.isCollapsed && selection.containsNode(target, true),
	);
}

export function RowActionsMenu({
	trigger,
	children,
	disabled = false,
	open: controlledOpen,
	onOpenChange,
}: {
	trigger?: ReactNode;
	children: ReactNode | ((open: boolean) => ReactNode);
	disabled?: boolean;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
}) {
	const row = useContext(RowMenuContext);
	const close = row?.close;
	const [open, setOpen] = useState(false);
	const anchor = row?.anchor;
	const visible = !disabled && (Boolean(anchor) || (controlledOpen ?? open));
	useEffect(() => {
		if (disabled && anchor) close?.();
	}, [anchor, close, disabled]);
	return (
		<DropdownMenu
			disabled={disabled}
			open={visible}
			onOpenChange={(next) => {
				if (!next) row?.close();
				setOpen(next);
				onOpenChange?.(next);
			}}
		>
			{trigger}
			<DropdownMenuContent
				keepMounted={Boolean(trigger)}
				anchor={anchor}
				finalFocus={
					anchor &&
					((interaction) =>
						interaction === "keyboard" ? anchor.returnFocus : true)
				}
			>
				{typeof children === "function" ? children(visible) : children}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

export function RowActionsTrigger({
	label,
	className,
}: {
	label: string;
	className?: string;
}) {
	return (
		<Tooltip content={label}>
			<DropdownMenuTrigger
				render={
					<Button
						variant="ghost"
						size="icon"
						className={className}
						aria-label={label}
					/>
				}
			>
				<Ellipsis aria-hidden="true" />
			</DropdownMenuTrigger>
		</Tooltip>
	);
}
