import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Braces,
  Code2,
  FlaskConical,
  Highlighter,
  Link2,
  ListChecks,
  Lock,
  MessageSquareText,
  Replace,
  ScrollText,
  ShieldCheck,
  TimerOff,
  TrainTrack,
  TriangleAlert,
  Undo2,
  WifiOff,
} from "lucide-react";
import { HeroDemo } from "@/components/landing/hero-demo";
import { PatternCode } from "@/components/tool/pattern-code";
import { Button } from "@/components/ui/button";
import { faqs } from "@/lib/faq";
import { LIBRARY } from "@/lib/regex/library";
import { siteConfig } from "@/lib/site";

const features = [
  { icon: Highlighter, title: "Live highlighting", text: "Every match lights up as you type, with each capture group in its own colour." },
  { icon: MessageSquareText, title: "Plain-language explanation", text: "The pattern is parsed into a tree and described token by token. Point at a token to see what it does." },
  { icon: TrainTrack, title: "Railroad diagram", text: "See the same pattern as a drawing: every route through it is one way it can match." },
  { icon: Braces, title: "Groups in detail", text: "A match list with index, range and every numbered and named group, linked to the text by hover." },
  { icon: Replace, title: "Replace, split and list", text: "Try a replacement with $1, $<name> and $&, split text, or extract matches with a template." },
  { icon: ListChecks, title: "Unit tests", text: "Lines that must match and lines that must not, re-checked on every edit with pass and fail marks." },
  { icon: TimerOff, title: "No frozen tabs", text: "Matching runs in a background worker with a time limit. Runaway patterns are stopped and explained." },
  { icon: TriangleAlert, title: "Mistake warnings", text: "Unescaped dots, greedy .* between delimiters, missing anchors and nested quantifiers are flagged." },
  { icon: Code2, title: "Code for eight languages", text: "JavaScript, TypeScript, Python, PHP, Java, C#, Go and Rust snippets, with notes on what is not portable." },
  { icon: BookOpen, title: "Pattern library", text: `${LIBRARY.length} common patterns, each explained and loaded with sample text and tests.` },
  { icon: ScrollText, title: "Searchable cheat sheet", text: "Every piece of syntax with a one-line description and a worked example." },
  { icon: Link2, title: "Save, share, undo", text: "Keep patterns in your browser, share one as a link, and step back through every change." },
];

const steps = [
  { n: "1", title: "Write the pattern", text: "Type a regular expression or load one from the library. Syntax colours and bracket matching show its structure, and errors point at the exact position." },
  { n: "2", title: "Test it on real text", text: "Paste the text you need to search. Matches and groups are highlighted live, and the unit tests tell you when an edit breaks a case." },
  { n: "3", title: "Understand and ship it", text: "Read the explanation, check the diagram, then copy a ready-made snippet for your language or share the whole experiment as a link." },
];

const picks = ["email", "url", "ipv4", "iso-date", "hex-colour", "slug", "semver", "trim"];

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: siteConfig.name,
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Any (runs in the browser)",
  description: siteConfig.description,
  url: siteConfig.url,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  featureList: features.map((f) => f.title),
};

export default function HomePage() {
  const samples = picks.map((id) => LIBRARY.find((e) => e.id === id)).filter((e) => e !== undefined);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* Hero */}
      <section className="relative overflow-hidden border-b border-border/60">
        <div className="bg-grid absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_70%_70%_at_50%_0%,black,transparent)]" aria-hidden="true" />
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border bg-background px-3 py-1 text-xs font-medium">
              <FlaskConical className="size-3.5 text-brand-ink" aria-hidden="true" /> Free · no sign-up · JavaScript flavour
            </p>
            <h1 className="mt-5 text-4xl leading-[1.05] font-bold tracking-tight sm:text-5xl lg:text-[3.4rem]">
              Test a regex. <span className="rounded-md bg-brand px-2 text-brand-foreground">See why</span> it matches.
            </h1>
            <p className="mt-5 max-w-xl text-lg text-muted-foreground">
              RegexLab is a regular expression tester, explainer and pattern library. Highlight matches live, read your pattern in plain language, catch slow and
              sloppy patterns, and copy code for eight languages. It all runs in your browser.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button asChild size="lg" className="h-11 bg-brand px-5 text-base text-brand-foreground hover:bg-brand/85">
                <Link href="/tester/">
                  Open the tester <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-11 px-5 text-base">
                <Link href="/library/">Browse the library</Link>
              </Button>
            </div>
            <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
              <li className="flex items-center gap-1.5">
                <Lock className="size-4 text-brand-ink" aria-hidden="true" /> Nothing is uploaded
              </li>
              <li className="flex items-center gap-1.5">
                <WifiOff className="size-4 text-brand-ink" aria-hidden="true" /> Works offline
              </li>
              <li className="flex items-center gap-1.5">
                <Undo2 className="size-4 text-brand-ink" aria-hidden="true" /> Undo everything
              </li>
            </ul>
          </div>
          <HeroDemo />
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20" aria-labelledby="features-title">
        <p className="text-sm font-semibold text-brand-ink">Features</p>
        <h2 id="features-title" className="mt-2 max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">
          Everything you need to get a pattern right
        </h2>
        <ul className="mt-10 grid gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <li key={f.title} className="bg-card p-5">
              <f.icon className="size-5 text-brand-ink" aria-hidden="true" />
              <h3 className="mt-3 font-semibold">{f.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* How it works */}
      <section className="border-y border-border/60 bg-muted/30" aria-labelledby="how-title">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <p className="text-sm font-semibold text-brand-ink">How it works</p>
          <h2 id="how-title" className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            From a guess to a pattern you trust
          </h2>
          <ol className="mt-10 grid gap-6 md:grid-cols-3">
            {steps.map((s) => (
              <li key={s.n} className="rounded-2xl border bg-card p-6">
                <span className="flex size-9 items-center justify-center rounded-lg bg-brand font-mono text-sm font-bold text-brand-foreground">{s.n}</span>
                <h3 className="mt-4 text-lg font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Library teaser */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20" aria-labelledby="library-title">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-brand-ink">Library</p>
            <h2 id="library-title" className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
              Start from a pattern that already works
            </h2>
          </div>
          <Button asChild variant="outline">
            <Link href="/library/">
              {`All ${LIBRARY.length} patterns`} <ArrowRight />
            </Link>
          </Button>
        </div>
        <ul className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {samples.map((entry) => (
            <li key={entry.id}>
              <Link
                href={`/tester/?example=${entry.id}`}
                className="group flex h-full flex-col rounded-xl border bg-card p-4 transition-colors outline-none hover:border-brand-ink/50 focus-visible:ring-3 focus-visible:ring-ring/40"
              >
                <span className="flex items-center justify-between gap-2 font-heading font-semibold">
                  {entry.title}
                  <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-brand-ink" aria-hidden="true" />
                </span>
                <span className="mt-1 text-sm text-muted-foreground">{entry.summary}</span>
                <span dir="ltr" className="mt-3 block overflow-hidden rounded-md bg-muted/60 px-2 py-1.5 text-[11.5px] text-ellipsis whitespace-nowrap">
                  <PatternCode pattern={entry.pattern} flags={entry.flags} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* Privacy */}
      <section className="border-y border-border/60 bg-muted/30" aria-labelledby="privacy-title">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-sm font-semibold text-brand-ink">Privacy</p>
            <h2 id="privacy-title" className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
              Your text never leaves your device
            </h2>
            <p className="mt-4 text-muted-foreground">
              Test text is often real data: log lines, customer records, access tokens. RegexLab has no server to send it to. The parser, the matcher and the code
              generator are all JavaScript running in your browser tab.
            </p>
            <Button asChild variant="link" className="mt-3 h-auto p-0 text-brand-ink">
              <Link href="/privacy/">
                Read the privacy policy <ArrowRight />
              </Link>
            </Button>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {[
              { icon: ShieldCheck, title: "No uploads", text: "Patterns and text are processed locally and never transmitted." },
              { icon: Lock, title: "No account", text: "Nothing to sign up for, and no tracking or advertising scripts." },
              { icon: Link2, title: "Private share links", text: "Shared content lives after the # in the link, which browsers do not send to servers." },
              { icon: WifiOff, title: "Offline friendly", text: "Load the page once, disconnect, and keep working." },
            ].map((item) => (
              <li key={item.title} className="rounded-xl border bg-card p-4">
                <item.icon className="size-5 text-brand-ink" aria-hidden="true" />
                <h3 className="mt-2 font-semibold">{item.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{item.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* FAQ teaser */}
      <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-20" aria-labelledby="faq-title">
        <p className="text-sm font-semibold text-brand-ink">FAQ</p>
        <h2 id="faq-title" className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
          Common questions
        </h2>
        <dl className="mt-8 divide-y rounded-2xl border bg-card">
          {faqs.slice(0, 4).map((f) => (
            <div key={f.q} className="p-5">
              <dt className="font-heading font-semibold">{f.q}</dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{f.a}</dd>
            </div>
          ))}
        </dl>
        <Button asChild variant="link" className="mt-4 h-auto p-0 text-brand-ink">
          <Link href="/faq/">
            All questions and answers <ArrowRight />
          </Link>
        </Button>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl bg-[#1c2b17] px-6 py-12 text-center text-white sm:px-12 sm:py-16">
          <div className="pointer-events-none absolute inset-0 opacity-20 [background-image:linear-gradient(to_right,#b5f23d33_1px,transparent_1px),linear-gradient(to_bottom,#b5f23d33_1px,transparent_1px)] [background-size:24px_24px]" aria-hidden="true" />
          <h2 className="relative text-3xl font-bold tracking-tight sm:text-4xl">
            Stop guessing what <span className="font-mono text-[#b5f23d]">.*</span> will do
          </h2>
          <p className="relative mx-auto mt-3 max-w-xl text-white/75">Open the tester, paste your text and watch the pattern work. Free, private and ready when the page loads.</p>
          <Button asChild size="lg" className="relative mt-7 h-11 bg-[#b5f23d] px-6 text-base text-[#1c2b17] hover:bg-[#c6f76a]">
            <Link href="/tester/">
              Open the tester <ArrowRight />
            </Link>
          </Button>
        </div>
      </section>
    </>
  );
}
