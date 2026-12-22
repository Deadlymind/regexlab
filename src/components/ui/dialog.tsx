"use client";

import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { dropSecondClick } from "./second-click";
import ui from "./ui.module.css";

/** A modal sheet: in the middle of a large window, from below on a phone. Its contents start fresh each time. */
export function Dialog({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useLocale();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (open && !element?.open) {
      element?.showModal();
      // The browser would start at the button that closes it. On a phone that is right for a list with a
      // search field: its keyboard would cover half of the list.
      const first = element?.querySelector<HTMLElement>("[data-first]") ?? element?.querySelector<HTMLElement>('input[type="text"], input[type="search"]');
      if (first && !(first instanceof HTMLInputElement && first.type === "search" && window.matchMedia("(pointer: coarse)").matches)) {
        first.focus();
        if (first instanceof HTMLInputElement) first.select();
      }
    }
    if (!open && element?.open) {
      element.close();
      dropSecondClick();
    }
  }, [open]);
  return (
    <dialog
      ref={dialog}
      className={ui.dialog}
      data-wide={wide || undefined}
      aria-labelledby={id}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {open ? (
        <div className={ui.inside}>
          <header>
            <h2 id={id}>{title}</h2>
            <button type="button" className={`${ui.button} ${ui.quiet} ${ui.bare}`} aria-label={t("Close")} onClick={onClose}>
              <X size={22} aria-hidden="true" />
            </button>
          </header>
          <div className={ui.content}>{children}</div>
        </div>
      ) : null}
    </dialog>
  );
}
