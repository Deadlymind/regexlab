// Draws the static image assets: the Open Graph card (public/og.png) and public/favicon.ico.
// Run it with `node scripts/make-assets.mjs` after changing the artwork.
// It uses sharp, which Next.js already installs.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const icon = readFileSync(join(root, "src/app/icon.svg"), "utf8");
const mark = icon.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");

const MONO = "Consolas, 'Courier New', monospace";
const SANS = "'Segoe UI', Arial, sans-serif";

// The pattern on the card, token by token, in the tester's syntax colours.
const tokens = [
  ["/", "#5f7a55"],
  ["(", "#9db392"],
  ["?<year>", "#7fb4ff"],
  ["\\d", "#7fb4ff"],
  ["{4}", "#d59bff"],
  [")", "#9db392"],
  ["-", "#f2f7ee"],
  ["(", "#9db392"],
  ["\\d", "#7fb4ff"],
  ["{2}", "#d59bff"],
  [")", "#9db392"],
  ["/", "#5f7a55"],
  ["g", "#b5f23d"],
];
const CHAR = 24.2; // advance of one 44 px monospace character
let x = 124;
const pattern = tokens
  .map(([text, fill]) => {
    const out = `<text x="${x}" y="212" font-family="${MONO}" font-size="44" font-weight="700" fill="${fill}" xml:space="preserve">${text.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</text>`;
    x += text.length * CHAR;
    return out;
  })
  .join("");

const chipNames = ["Explain", "Diagram", "Replace", "Tests", "8 languages", "Library"];
let chipX = 96;
const chips = chipNames
  .map((name) => {
    const width = 36 + name.length * 13.5;
    const chip = `<g><rect x="${chipX}" y="486" width="${width}" height="46" rx="23" fill="#22361c" stroke="#3a5a2f"/><text x="${chipX + width / 2}" y="516" font-family="${MONO}" font-size="22" fill="#d7f5a6" text-anchor="middle">${name}</text></g>`;
    chipX += width + 12;
    return chip;
  })
  .join("");

const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <pattern id="grid" width="30" height="30" patternUnits="userSpaceOnUse"><path d="M30 0H0V30" fill="none" stroke="#24381e" stroke-width="1"/></pattern>
    <radialGradient id="glow" cx="88%" cy="8%" r="65%"><stop offset="0" stop-color="#b5f23d" stop-opacity=".28"/><stop offset="1" stop-color="#b5f23d" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="1200" height="630" fill="#141f11"/>
  <rect width="1200" height="630" fill="url(#grid)"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  <g transform="translate(96 52) scale(1.75)">${mark}</g>
  <text x="170" y="93" font-family="${SANS}" font-size="40" font-weight="700" fill="#ffffff">Regex<tspan fill="#b5f23d">Lab</tspan></text>
  <rect x="96" y="150" width="1008" height="96" rx="14" fill="#0e160c" stroke="#3a5a2f" stroke-width="2"/>
  ${pattern}
  <text x="96" y="340" font-family="${SANS}" font-size="66" font-weight="700" fill="#ffffff">Test a regex.</text>
  <text x="96" y="420" font-family="${SANS}" font-size="66" font-weight="700" fill="#b5f23d">See why it matches.</text>
  ${chips}
  <text x="96" y="584" font-family="${SANS}" font-size="26" fill="#a9c29d">Free regex tester, explainer and pattern library · runs in your browser</text>
</svg>`;

mkdirSync(join(root, "public"), { recursive: true });
await sharp(Buffer.from(og)).png({ compressionLevel: 9 }).toFile(join(root, "public/og.png"));

// favicon.ico for browsers that ask for it by name: an ICO container around a 32 px PNG.
const faviconPng = await sharp(Buffer.from(icon), { density: 72 }).resize(32, 32).png({ compressionLevel: 9 }).toBuffer();
const ico = Buffer.alloc(22);
ico.writeUInt16LE(1, 2); // type: icon
ico.writeUInt16LE(1, 4); // one image
ico.writeUInt8(32, 6); // width
ico.writeUInt8(32, 7); // height
ico.writeUInt16LE(1, 10); // colour planes
ico.writeUInt16LE(32, 12); // bits per pixel
ico.writeUInt32LE(faviconPng.length, 14);
ico.writeUInt32LE(22, 18); // offset of the image data
writeFileSync(join(root, "public/favicon.ico"), Buffer.concat([ico, faviconPng]));

console.log("og.png and favicon.ico written");
