export const siteConfig = {
  name: "RegexLab",
  tagline: "Free regex tester, explainer and pattern library",
  description:
    "Test, explain and debug JavaScript regular expressions in your browser for free. Live match highlighting, capture groups, a plain-language explanation, a railroad diagram, replace and split modes, unit tests, code for eight languages and a library of common patterns. Nothing leaves your device.",
  /** Set NEXT_PUBLIC_SITE_URL at build time to your production URL. */
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  keywords: [
    "regex tester",
    "regular expression tester",
    "regex explainer",
    "javascript regex",
    "regex debugger",
    "regex cheat sheet",
    "regex library",
    "regex railroad diagram",
    "regex replace online",
    "regex to python",
    "catastrophic backtracking",
  ],
};

export const navLinks = [
  { href: "/tester/", label: "Tester" },
  { href: "/library/", label: "Library" },
  { href: "/cheatsheet/", label: "Cheat sheet" },
  { href: "/faq/", label: "FAQ" },
];
