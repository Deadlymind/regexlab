import { Hero } from "@/components/home/hero";
import { LineOfLessons } from "@/components/home/line-of-lessons";
import { Runaway } from "@/components/home/runaway";
import { SignalBox } from "@/components/home/signal-box";
import { departures, tryAll } from "@/lib/rail/board";
import { tamePattern, wildPattern } from "@/lib/rail/growth";
import { run } from "@/lib/rail/stepper";
import { planTrip } from "@/lib/rail/trip";
import { siteConfig } from "@/lib/site";

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: siteConfig.name,
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Any (runs in the browser)",
  description: siteConfig.description,
  url: siteConfig.url,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

const text = "ada@example.com";
/** Patterns that recognise something, in an order that fills the rows of the panel. */
const lines = ["email", "url", "iso-date", "hex-colour", "ipv4", "semver", "domain", "uuid", "time-24h", "slug", "iso-datetime", "username", "number", "phone-e164", "markdown-link", "file-extension", "mac-address", "hashtag", "quoted-string", "key-value"];

/** The steps for one to twenty letters, counted while the page is built. */
function stepsOf(pattern: string): number[] {
  const trip = planTrip(pattern, "");
  if (!trip.ok || !trip.program) throw new Error(`${pattern} cannot be run`);
  const { program } = trip;
  return Array.from({ length: 20 }, (_, index) => run(program, "a".repeat(index + 1), { limit: 1e8, keep: 0 }).count);
}

export default function HomePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <Hero>
        <h1>See your regex run, stop by stop</h1>
        <p>RegexLab draws a pattern as a railway line and sends your text through it, character by character. Press Go and watch where it has to back up.</p>
      </Hero>
      <Runaway wild={stepsOf(wildPattern)} tame={stepsOf(tamePattern)} />
      <LineOfLessons />
      <SignalBox first={tryAll(departures(lines), text)} text={text} />
    </>
  );
}
