"use client";

import { Check, Monitor, Moon, Sun } from "lucide-react";
import { ThemeProvider as Provider, useTheme } from "next-themes";
import { type ReactNode, useSyncExternalStore } from "react";
import { Menu } from "@/components/ui/menu";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import s from "./shell.module.css";

export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <Provider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {children}
    </Provider>
  );
}

const choices = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "System", icon: Monitor },
] as const;

const never = () => () => undefined;

export function ThemeButton() {
  useLocale();
  const { theme, setTheme } = useTheme();
  // The stored choice is only known in the browser.
  const known = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  return (
    <Menu
      caret={false}
      className={s.icon}
      name={t("Change theme")}
      label={
        <>
          <Sun size={21} strokeWidth={2} aria-hidden="true" className={s.sun} />
          <Moon size={21} strokeWidth={2} aria-hidden="true" className={s.moon} />
        </>
      }
    >
      {(close) =>
        choices.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={known && theme === id}
            onClick={() => {
              setTheme(id);
              close();
            }}
          >
            <Icon size={19} aria-hidden="true" />
            <span>{t(label)}</span>
            {known && theme === id ? <Check size={18} aria-hidden="true" className={s.chosen} /> : null}
          </button>
        ))
      }
    </Menu>
  );
}
