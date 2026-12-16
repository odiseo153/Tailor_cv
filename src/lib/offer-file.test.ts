import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { cleanOfferText } = await import("./offer-file");

describe("cleanOfferText", () => {
  it("collapses spaces and blank lines", () => {
    expect(cleanOfferText("  Backend   Engineer \r\n\n\n\n Requisitos:\t Node  ")).toBe("Backend Engineer\n\nRequisitos: Node");
  });

  it("caps very long text", () => {
    expect(cleanOfferText("a".repeat(70_000))).toHaveLength(60_000);
  });
});
