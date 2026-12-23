"use client";

import { ChevronDown, type LucideIcon } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useId, useRef } from "react";
import { dropSecondClick } from "./second-click";
import ui from "./ui.module.css";

/**
 * A button with a sheet beside it. The browser's own popover closes it, by Escape and by a click
 * elsewhere; here it only gets its place and the arrow keys.
 */
export function Menu({
  label,
  name,
  icon: Icon,
  className = `${ui.button}`,
  caret = true,
  children,
}: {
  label?: ReactNode;
  /** Said instead of the label when that is no text. */
  name?: string;
  icon?: LucideIcon;
  className?: string;
  caret?: boolean;
  children: ReactNode | ((close: () => void) => ReactNode);
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);

  // Below the button when there is room, above it when there is not, and never outside the window.
  const place = () => {
    const from = button.current?.getBoundingClientRect();
    const menu = sheet.current;
    if (!from || !menu) return;
    menu.style.maxHeight = "";
    const { offsetWidth: width, offsetHeight: height } = menu;
    const above = from.top - 14;
    const below = window.innerHeight - from.bottom - 14;
    const down = below >= height || below >= above;
    const room = Math.max(160, down ? below : above);
    menu.style.maxHeight = `${room}px`;
    menu.style.visibility = "";
    menu.style.top = `${down ? from.bottom + 6 : Math.max(8, from.top - 6 - Math.min(height, room))}px`;
    const start = document.documentElement.dir === "rtl" ? from.right - width : from.left;
    menu.style.left = `${Math.min(Math.max(8, start), Math.max(8, window.innerWidth - width - 8))}px`;
  };
  const close = () => {
    document.getElementById(id)?.hidePopover();
    dropSecondClick();
  };
  const press = (event: KeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!by || !(event.target instanceof HTMLElement) || event.target.matches("input, select, textarea")) return;
    const stops = [...event.currentTarget.querySelectorAll<HTMLElement>("a[href], button:not(:disabled)")];
    if (!stops.length) return;
    event.preventDefault();
    stops[(stops.indexOf(event.target) + by + stops.length) % stops.length].focus();
  };
  return (
    <>
      <button ref={button} type="button" popoverTarget={id} aria-label={name} title={name} className={className}>
        {Icon ? <Icon size={20} strokeWidth={2} aria-hidden="true" /> : null}
        {label}
        {caret ? <ChevronDown size={16} strokeWidth={2.25} aria-hidden="true" className={ui.caret} /> : null}
      </button>
      <div
        ref={sheet}
        id={id}
        popover="auto"
        className={ui.menu}
        onKeyDown={press}
        onBeforeToggle={(event) => {
          // Its size is only known once it is open: until it has its place, nobody sees it.
          if (event.newState === "open") event.currentTarget.style.visibility = "hidden";
        }}
        onToggle={(event) => {
          if (event.newState !== "open") return;
          place();
          sheet.current?.querySelector<HTMLElement>("a[href], button:not(:disabled), input")?.focus({ preventScroll: true });
        }}
      >
        {typeof children === "function" ? children(close) : children}
      </div>
    </>
  );
}
