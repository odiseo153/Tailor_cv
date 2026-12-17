import { describe, expect, it } from "vitest";
import { internalPath } from "./internal-path";

describe("internalPath", () => {
  it("keeps paths on this site", () => {
    expect(internalPath("/buscar-trabajo", "/")).toBe("/buscar-trabajo");
    expect(internalPath("/generar-cv?x=1#a", "/")).toBe("/generar-cv?x=1#a");
  });

  it("falls back for other sites or missing values", () => {
    for (const url of ["//evil.example.com", "/\\evil.example.com", "https://evil.example.com", "javascript:alert(1)", "", null]) {
      expect(internalPath(url, "/profile")).toBe("/profile");
    }
  });
});
