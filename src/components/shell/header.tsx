"use client";

import { Menu as Lines } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LanguageMenu } from "@/app/language";
import { Menu } from "@/components/ui/menu";
import { t } from "@/i18n";
import { LoadoutButton } from "@/kit";
import { navLinks, siteConfig } from "@/lib/site";
import { useLocale } from "@/use-locale";
import s from "./shell.module.css";
import { ThemeButton } from "./theme";

export function Header() {
  useLocale();
  const path = usePathname();
  const here = (href: string) => (path === href ? "page" : undefined);
  return (
    <header className={s.header}>
      <div className={`${s.row} wrap`}>
        <Link href="/" className={s.brand} aria-current={here("/")}>
          <Image src="/icon.svg" alt="" width={34} height={34} unoptimized loading="eager" />
          <span translate="no">{siteConfig.name}</span>
        </Link>
        <nav aria-label={t("Main")} className={s.nav}>
          {navLinks.map((link) => (
            <Link key={link.href} href={link.href} aria-current={here(link.href)}>
              {t(link.label)}
            </Link>
          ))}
        </nav>
        <div className={s.right}>
          <LanguageMenu />
          <ThemeButton />
          <div className={s.pages}>
            <Menu caret={false} className={s.icon} name={t("Menu")} label={<Lines size={23} aria-hidden="true" />}>
              {(close) =>
                navLinks.map((link) => (
                  <Link key={link.href} href={link.href} aria-current={here(link.href)} onClick={close}>
                    {t(link.label)}
                  </Link>
                ))
              }
            </Menu>
          </div>
          <LoadoutButton />
        </div>
      </div>
    </header>
  );
}
