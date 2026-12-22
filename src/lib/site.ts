export const siteConfig = {
  name: "RegexLab",
  tagline: "Free regex tester, explainer and pattern library",
  description:
    "Test, explain and debug JavaScript regular expressions in your browser for free. Watch a pattern run step by step on a railway diagram, with live matches, capture groups, a plain-language explanation, replace and split modes, unit tests, code for eight languages and a library of common patterns. Nothing leaves your device.",
  /** Set NEXT_PUBLIC_SITE_URL at build time to your production URL. */
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  source: "https://github.com/Deadlymind/regexlab",
  loadout: "https://deadlymind.com/loadout",
  keywords: [
    "regex tester",
    "regular expression tester",
    "regex explainer",
    "javascript regex",
    "regex debugger",
    "regex step by step",
    "regex visualizer",
    "regex cheat sheet",
    "regex library",
    "regex railroad diagram",
    "regex replace online",
    "regex to python",
    "catastrophic backtracking",
  ],
};

export const socialImage = { url: "/social/en.png", width: 1200, height: 630, alt: "RegexLab — free regex tester, explainer and pattern library" };

export const navLinks = [
  { href: "/tester/", label: "Tester" },
  { href: "/lessons/", label: "Lessons" },
  { href: "/library/", label: "Library" },
  { href: "/cheatsheet/", label: "Cheat sheet" },
  { href: "/faq/", label: "FAQ" },
] as const;
