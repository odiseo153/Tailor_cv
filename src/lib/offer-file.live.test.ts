import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/**
 * Reads real offer files: OFFER_FILES_DIR=/dir with offer.pdf and offer.png (both containing
 * "Node.js" and "PostgreSQL"). The OCR run downloads its language data once.
 */
const DIR = process.env.OFFER_FILES_DIR;

describe.skipIf(!DIR)("offer files (live)", () => {
  it("reads the text layer of a PDF", async () => {
    const { pdfOfferText } = await import("./offer-file");
    const text = await pdfOfferText(readFileSync(path.join(DIR!, "offer.pdf")));
    expect(text).toMatch(/Node\.js/);
    expect(text).toMatch(/PostgreSQL/);
  });

  it("reads an offer screenshot with OCR", async () => {
    const { imageOfferText } = await import("./offer-file");
    const text = await imageOfferText(readFileSync(path.join(DIR!, "offer.png")));
    expect(text).toMatch(/Node\.?js/i);
    expect(text).toMatch(/PostgreSQL/i);
  }, 120_000);
});
