import type { Metadata } from "next";
import page from "@/components/pages/page.module.css";
import { StoredWork } from "@/components/pages/stored-work";
import { DesignNote } from "@/design/DesignSwitch";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "RegexLab tests, explains and converts your regular expressions entirely in your browser. No uploads, no accounts, no database and no tracking.",
  alternates: { canonical: "/privacy/" },
};

/** With `cookie` the one cookie is named at the end of the section. */
const sections: { title: string; body: string[]; cookie?: true }[] = [
  {
    title: "What happens to what you type",
    body: [
      "Your pattern is read by a parser that is part of the page, and matched against your text by your browser's own regular expression engine, in the background of the same tab. The line, the explanation, the examples, the checks and the code are made on your device from the same input.",
      "Test text is often real data, such as log lines or customer records. It stays in the tab and, as described below, in the storage of your browser. It is not transmitted anywhere.",
    ],
  },
  {
    title: "What stays in your browser",
    body: [
      "So that nothing is lost when you close the tab, your browser keeps the pattern you are working on with its flags, text and tests, the patterns you save, what you wrote in the lessons, your language, your theme and whether the line is folded away. If two tabs hold different work, it keeps both for a while.",
      "All of it stays on this device. The button above removes the work, the saved patterns and the lessons, also those of the classic design. Clearing the data of this site in your browser settings removes everything.",
    ],
    cookie: true,
  },
  {
    title: "Files",
    body: [
      "A text file that you open or drop on the page is read by the page itself. Exported files are made on your device too. If you choose another Loadout app under “Send to…”, it opens in a new tab and takes the file over from this tab, without a server in between.",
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
    title: "Data we collect",
    body: [
      "Your patterns, your test text and your tests never reach us, and we do not ask for any personal information.",
      "The site is delivered as static files. Like any website, the hosting provider that serves those files may keep standard technical access logs (such as IP address, browser type and time of request) for security and reliability. These logs never contain what you type into the tester.",
    ],
  },
  {
    title: "Third parties",
    body: ["No third-party analytics, advertising or tracking scripts are loaded by the application. Fonts are bundled with the site and served from the same place as the rest of the pages."],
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
    <div className="wrap">
      <div className={page.head}>
        <h1>Privacy policy</h1>
        <p>Your patterns and test text are processed on your device and are never uploaded. There is no account, no database and no tracking.</p>
      </div>
      <StoredWork />
      <div className={page.prose}>
        {sections.map((section) => (
          <section key={section.title}>
            <h2>{section.title}</h2>
            <div>
              {section.body.map((text) => (
                <p key={text}>{text}</p>
              ))}
              {section.cookie ? <DesignNote /> : null}
            </div>
          </section>
        ))}
      </div>
      <p className={page.date}>Last changed on 23 December 2026</p>
    </div>
  );
}
