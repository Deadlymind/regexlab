import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { DesignNote } from "@/design/DesignSwitch";

export const metadata: Metadata = {
  title: "Privacy policy",
  description:
    "RegexLab tests, explains and converts your regular expressions entirely in your browser. No uploads, no accounts, no database and no tracking.",
  alternates: { canonical: "/privacy/" },
};

const sections: { title: string; body: string[] }[] = [
  {
    title: "The short version",
    body: [
      "RegexLab never receives your patterns or your test text. Everything you type is parsed, matched and explained by code running inside your own browser tab. We have no servers that process your input, no database and no user accounts.",
    ],
  },
  {
    title: "What happens to what you type",
    body: [
      "Your pattern is read by a parser that is part of the page, and matched against your text by your browser's own regular expression engine, in a background thread (a Web Worker) on your device. The explanation, the diagram, the warnings and the code snippets are all generated locally from the same input.",
      "Test text is often real data, such as log lines or customer records. It stays in the tab's memory and, as described below, in your browser's local storage. It is not transmitted anywhere.",
    ],
  },
  {
    title: "Data we collect",
    body: [
      "RegexLab does not collect, store or transmit your patterns, your test text, your tests or any personal information.",
      "The site is delivered as static files. Like any website, the hosting provider that serves those files may keep standard technical access logs (such as IP address, browser type and time of request) for security and reliability. These logs never contain what you type into the tester.",
    ],
  },
  {
    title: "Cookies and local storage",
    body: [
      "RegexLab does not use tracking or advertising cookies. Three things are saved in your browser's local storage so they persist between visits: your light or dark theme preference, the experiment you are working on (pattern, flags, test text, tests and mode), and any patterns you save with the Save button.",
      "This data stays on your device. You can remove saved patterns one by one in the Saved panel, and clear everything at any time from your browser settings.",
    ],
  },
  {
    title: "Share links",
    body: [
      "When you press Share, the pattern, flags, test text and tests are packed into the part of the link after the # sign. Browsers do not send that part of an address to the server when the link is opened, so the content is only read by the browser of the person who opens it.",
      "A share link contains everything in your test text. Anyone who has the link can read it, so do not share links that contain secrets, and remember that chat and email apps may keep a copy of links you send.",
    ],
  },
  {
    title: "Clipboard access",
    body: ["The Copy buttons write to your clipboard when you press them. RegexLab never reads your clipboard."],
  },
  {
    title: "Third parties",
    body: [
      "No third-party analytics, advertising or tracking scripts are loaded by the application. Fonts are bundled with the site and served from the same place as the rest of the pages.",
    ],
  },
  {
    title: "Working offline",
    body: ["Once the tester has loaded you can disconnect from the internet and keep working. This is a simple way to verify that nothing is sent anywhere."],
  },
  {
    title: "Changes to this policy",
    body: ["If this policy changes, the updated version will be published on this page with a new revision date."],
  },
];

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-24">
      <p className="text-sm font-semibold text-brand-ink">Privacy</p>
      <h1 className="mt-2 text-4xl font-bold tracking-tight">Privacy policy</h1>
      <p className="mt-3 text-sm text-muted-foreground">Last updated: December 19, 2026</p>
      <div className="mt-8 flex items-start gap-3 rounded-2xl border border-brand-ink/30 bg-brand-soft/60 p-5">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-brand-ink" aria-hidden="true" />
        <p className="text-[15px] leading-relaxed">
          Your patterns and test text are processed on your device and are never uploaded. There is no account, no database and no tracking.
        </p>
      </div>
      <div className="mt-10 space-y-9">
        {sections.map((s) => (
          <section key={s.title}>
            <h2 className="text-xl font-semibold tracking-tight">{s.title}</h2>
            <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-muted-foreground">
              {s.body.map((p) => (
                <p key={p}>{p}</p>
              ))}
              {s.title === "Cookies and local storage" ? <DesignNote /> : null}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
