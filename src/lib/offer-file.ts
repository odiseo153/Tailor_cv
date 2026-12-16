import "server-only";

import os from "node:os";
import path from "node:path";

/** Below this many characters an OCR result is treated as unreadable. */
export const MIN_OFFER_CHARS = 80;
const MAX_OFFER_CHARS = 60_000;

export const OFFER_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);

/** Same whitespace rules for every source, capped like a pasted offer. */
export function cleanOfferText(text: string): string {
  return text
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_OFFER_CHARS);
}

/** Text layer of a PDF offer (no model involved). Scanned PDFs without text return "". */
export async function pdfOfferText(data: Buffer): Promise<string> {
  // The legacy build runs in Node without a worker.
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.js");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false, useSystemFonts: true }).promise;
  try {
    const pages: string[] = [];
    for (let number = 1; number <= Math.min(doc.numPages, 20); number++) {
      const content = await (await doc.getPage(number)).getTextContent();
      pages.push(content.items.map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "")).join(""));
    }
    return cleanOfferText(pages.join("\n"));
  } finally {
    await doc.destroy();
  }
}

/** OCR of an offer screenshot, in English and Spanish (no model involved). */
export async function imageOfferText(data: Buffer): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker(["eng", "spa"], undefined, {
    cachePath: path.join(os.tmpdir(), "tailorcv-tesseract"),
    // Worker failures reject the call below instead of crashing the server.
    errorHandler: (error: unknown) => console.error("[ocr]", error),
  });
  try {
    const { data: result } = await worker.recognize(data);
    return cleanOfferText(result.text ?? "");
  } finally {
    await worker.terminate();
  }
}
