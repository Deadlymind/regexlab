import type { Metadata } from "next";
import Link from "next/link";
import page from "@/components/pages/page.module.css";
import { Footer } from "@/components/shell/footer";
import { Header } from "@/components/shell/header";
import ui from "@/components/ui/ui.module.css";

export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false },
};

export default function NotFound() {
  return (
    <>
      <a href="#content" className="skip">
        Skip to the content
      </a>
      <Header />
      <main id="content" tabIndex={-1} className={`${page.lost} wrap`}>
        {/* The line ends at a buffer stop. */}
        <svg viewBox="0 0 900 80" preserveAspectRatio="xMinYMid meet" aria-hidden="true">
          <path d="M-900 46H640" stroke="var(--red)" strokeWidth="11" fill="none" />
          <circle cx="60" cy="46" r="8" fill="#fff" stroke="#1c2126" strokeWidth="4" />
          <circle cx="330" cy="46" r="8" fill="#fff" stroke="#1c2126" strokeWidth="4" />
          <path d="M640 14v56M640 22l-26 48M622 30h36" stroke="var(--ink)" strokeWidth="9" strokeLinecap="square" fill="none" />
          <path d="M456 24h56l22 22-22 22h-56z" fill="var(--ink)" />
          <circle cx="508" cy="46" r="6" fill="#ffb81f" />
        </svg>
        <h1>No match for this page</h1>
        <p>The link may be broken, or the page may have moved.</p>
        <nav aria-label="Other pages">
          <Link href="/tester/" className={`${ui.button} ${ui.main}`}>
            Open the tester
          </Link>
          <Link href="/" className={ui.button}>
            Home
          </Link>
        </nav>
      </main>
      <Footer />
    </>
  );
}
