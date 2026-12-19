import { EMPTY_STATE, sanitizeState, type LabState } from "./state";

/**
 * Share links keep the whole experiment in the URL fragment (the part after #), which browsers never send to a server.
 * Format: `#s=1.<base64url of UTF-8 JSON>`.
 */

const PREFIX = "s=1.";

interface Packed {
  p: string;
  f?: string;
  t?: string;
  m?: string;
  r?: string;
  l?: string;
  /** Tests as [text, 1 for "must match" or 0 for "must not match"]. */
  c?: [string, 0 | 1][];
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** The fragment (without the leading #) that restores `state`. */
export function encodeShare(state: LabState): string {
  const packed: Packed = { p: state.pattern };
  if (state.flags) packed.f = state.flags;
  if (state.text) packed.t = state.text;
  if (state.mode !== "match") packed.m = state.mode;
  if (state.replacement) packed.r = state.replacement;
  if (state.template !== EMPTY_STATE.template) packed.l = state.template;
  if (state.tests.length > 0) packed.c = state.tests.map((t) => [t.text, t.expect === "match" ? 1 : 0]);
  return PREFIX + toBase64Url(new TextEncoder().encode(JSON.stringify(packed)));
}

/** Reads a fragment made by {@link encodeShare}. Accepts it with or without the leading #. Returns null for anything else. */
export function decodeShare(fragment: string): LabState | null {
  const body = fragment.startsWith("#") ? fragment.slice(1) : fragment;
  if (!body.startsWith(PREFIX)) return null;
  try {
    const json = new TextDecoder("utf-8", { fatal: true }).decode(fromBase64Url(body.slice(PREFIX.length)));
    const packed = JSON.parse(json) as Partial<Packed>;
    if (typeof packed !== "object" || packed === null) return null;
    return sanitizeState({
      pattern: packed.p,
      flags: packed.f ?? "",
      text: packed.t ?? "",
      mode: packed.m ?? "match",
      replacement: packed.r ?? "",
      template: packed.l ?? EMPTY_STATE.template,
      tests: Array.isArray(packed.c)
        ? packed.c.filter((c) => Array.isArray(c)).map((c) => ({ text: c[0], expect: c[1] === 0 ? "none" : "match" }))
        : [],
    });
  } catch {
    return null;
  }
}
