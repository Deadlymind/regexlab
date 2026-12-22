import type { Metadata } from "next";
import Link from "next/link";
import page from "@/components/pages/page.module.css";
import ui from "@/components/ui/ui.module.css";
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
  mainEntity: faqs.map((faq) => ({ "@type": "Question", name: faq.q, acceptedAnswer: { "@type": "Answer", text: faq.a } })),
};

export default function FaqPage() {
  return (
    <div className={`${page.questions} wrap`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className={page.aside}>
        <h1>Frequently asked questions</h1>
        <p>What RegexLab does, how it treats your data, and a few things worth knowing about regular expressions.</p>
        <Link href="/tester/" className={`${ui.button} ${ui.main}`}>
          Open the tester
        </Link>
      </div>
      <div>
        {faqs.map((faq, index) => (
          <details key={faq.q} open={index === 0}>
            <summary>
              <h2>{faq.q}</h2>
            </summary>
            <p>{faq.a}</p>
          </details>
        ))}
      </div>
    </div>
  );
}
