import type { Metadata, Viewport } from "next";
import { B612_Mono, Barlow, Barlow_Condensed } from "next/font/google";
import { ThemeProvider } from "@/components/shell/theme";
import { Kit } from "@/kit";
import { Arrive } from "@/kit/Arrive";
import { navLinks, siteConfig, socialImage } from "@/lib/site";
import { LanguageRuntime } from "./language";
import "./globals.css";

const sign = Barlow_Condensed({ variable: "--font-sign", subsets: ["latin"], weight: ["600", "700"], display: "swap" });
const text = Barlow({ variable: "--font-text", subsets: ["latin"], weight: ["400", "500", "600"], display: "swap" });
/** Made for the screens of aircraft cockpits, where 0 and O or 1 and l must not be mixed up. */
const code = B612_Mono({ variable: "--font-code", subsets: ["latin"], weight: ["400", "700"], display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: `${siteConfig.name} — ${siteConfig.tagline}`,
    template: `%s · ${siteConfig.name}`,
  },
  description: siteConfig.description,
  keywords: siteConfig.keywords,
  applicationName: siteConfig.name,
  alternates: { canonical: "/" },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml", sizes: "any" }], apple: "/icons/apple.png" },
  openGraph: {
    type: "website",
    siteName: siteConfig.name,
    title: `${siteConfig.name} — ${siteConfig.tagline}`,
    description: siteConfig.description,
    url: "/",
    images: [socialImage],
  },
  twitter: {
    card: "summary_large_image",
    title: `${siteConfig.name} — ${siteConfig.tagline}`,
    description: siteConfig.description,
    images: [socialImage.url],
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e5e6e3" },
    { media: "(prefers-color-scheme: dark)", color: "#15191d" },
  ],
};

const pages = [{ href: "/", title: "Home" }, ...navLinks.map(({ href, label }) => ({ href, title: label })), { href: "/privacy/", title: "Privacy" }];

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${sign.variable} ${text.variable} ${code.variable}`}>
      <body>
        <Arrive />
        <ThemeProvider>
          {children}
          <Kit app="regexlab" pages={pages} />
        </ThemeProvider>
        <LanguageRuntime />
      </body>
    </html>
  );
}
