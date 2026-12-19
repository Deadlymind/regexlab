import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { faqs } from "@/lib/faq";

export const metadata: Metadata = {
  title: "FAQ",
  description:
    "Answers about RegexLab, the free in-browser regex tester: privacy, the JavaScript flavour, flags, catastrophic backtracking, replace and split modes, unit tests, code generation and share links.",
  alternates: { canonical: "/faq/" },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
};

export default function FaqPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-24">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <p className="text-sm font-semibold text-brand-ink">FAQ</p>
      <h1 className="mt-2 text-4xl font-bold tracking-tight">Frequently asked questions</h1>
      <p className="mt-4 text-lg text-muted-foreground">What RegexLab does, how it treats your data, and a few things worth knowing about regular expressions.</p>
      <Accordion type="single" collapsible defaultValue="item-0" className="mt-10 rounded-2xl border bg-card px-5">
        {faqs.map((f, i) => (
          <AccordionItem key={f.q} value={`item-${i}`}>
            <AccordionTrigger className="text-base">{f.q}</AccordionTrigger>
            <AccordionContent className="text-[15px] leading-relaxed text-muted-foreground">{f.a}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
      <div className="mt-12 flex flex-col items-start gap-3 rounded-2xl border bg-muted/30 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="font-heading font-semibold">Still curious?</div>
          <div className="text-sm text-muted-foreground">The fastest way to find out is to try a pattern from the library.</div>
        </div>
        <Button asChild className="bg-brand text-brand-foreground hover:bg-brand/85">
          <Link href="/tester/?example=iso-date">
            Try the tester <ArrowRight />
          </Link>
        </Button>
      </div>
    </div>
  );
}
