/** Reading a file that somebody opens as text, whatever wrote it. */

export type Encoding = "UTF-8" | "UTF-16" | "Windows-1252";

/** Null when the bytes are no text at all: a picture, an archive, a program. */
export function decodeText(bytes: Uint8Array): { text: string; as: Encoding } | null {
  const [a, b] = bytes;
  if (a === 0xff && b === 0xfe) return { text: new TextDecoder("utf-16le").decode(bytes), as: "UTF-16" };
  if (a === 0xfe && b === 0xff) return { text: new TextDecoder("utf-16be").decode(bytes), as: "UTF-16" };
  // Texts have no zero bytes. Nearly everything else has, right at the beginning.
  if (bytes.subarray(0, 8192).includes(0)) return null;
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), as: "UTF-8" };
  } catch {
    return { text: new TextDecoder("windows-1252").decode(bytes), as: "Windows-1252" };
  }
}
