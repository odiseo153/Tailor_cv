import { describe, expect, it } from "vitest";
import { improvementIssues, isImprovement, deterministicScore, type ReviewedChecks } from "./improve";

const checks = (overrides: Partial<ReviewedChecks> = {}): ReviewedChecks => ({
  keywords: { matched: ["react"], unsupportedInCv: [], missingSupported: [], gaps: [], score: 80 },
  claims: { numbers: [], certifications: [], years: [] },
  quality: { defects: [], letterWords: null },
  clean: true,
  checkedAt: "2026-12-16T00:00:00.000Z",
  ...overrides,
});

const review = (total: number, fixes: string[] = [], fabrications: string[] = []) => ({
  total,
  scores: { roleFit: 20, evidence: 10, ats: 10, letter: null, honesty: 10, clarity: 8 },
  verdict: "fix_first" as const,
  fixes,
  fabrications,
});

describe("improvementIssues", () => {
  it("sends letter fixes to the letter and the rest to the CV", () => {
    const issues = improvementIssues(
      checks({
        keywords: { matched: [], unsupportedInCv: ["Kubernetes"], missingSupported: ["PostgreSQL"], gaps: [], score: 50 },
        claims: { numbers: ["40%"], certifications: [], years: [] },
        quality: { defects: ["CV uses stock phrases: dynamic.", "Cover letter is 120 words; aim for 250-350."], letterWords: 120 },
        review: review(60, ["Quantify the API work in the summary", "The letter should name the company"]),
      }),
      true,
    );
    expect(issues.cv.join("\n")).toMatch(/Kubernetes/);
    expect(issues.cv.join("\n")).toMatch(/PostgreSQL/);
    expect(issues.cv.join("\n")).toMatch(/stock phrases/);
    expect(issues.cv.join("\n")).toMatch(/Quantify/);
    expect(issues.cv.join("\n")).not.toMatch(/letter/i);
    expect(issues.letter.join("\n")).toMatch(/120 words/);
    expect(issues.letter.join("\n")).toMatch(/name the company/);
    // An unsupported figure may be in either document.
    expect(issues.cv.join("\n")).toMatch(/40%/);
    expect(issues.letter.join("\n")).toMatch(/40%/);
  });

  it("asks nothing of a letter that does not exist", () => {
    const issues = improvementIssues(
      checks({ quality: { defects: ["Cover letter has 3 em dashes; use at most one."], letterWords: 300 } }),
      false,
    );
    expect(issues.letter).toEqual([]);
    expect(issues.cv).toEqual([]);
  });

  it("reads checks saved before some lists existed", () => {
    const old = {
      keywords: { matched: [], missingSupported: ["Go"], gaps: [], score: 60 },
      claims: { numbers: [], certifications: [], years: [] },
      clean: true,
      checkedAt: "",
    };
    const issues = improvementIssues(old as unknown as ReviewedChecks, false);
    expect(issues.cv.join("\n")).toMatch(/"Go"/);
  });
});

describe("isImprovement", () => {
  it("compares AI review totals when both versions have one", () => {
    expect(isImprovement(checks({ review: review(62) }), checks({ review: review(74) }))).toBe(true);
    expect(isImprovement(checks({ review: review(74) }), checks({ review: review(70) }))).toBe(false);
  });

  it("rejects a version with more unsupported claims even if it scores higher", () => {
    const before = checks({ review: review(60) });
    const after = checks({ review: review(80), claims: { numbers: ["3x"], certifications: [], years: [] } });
    expect(isImprovement(before, after)).toBe(false);
  });

  it("falls back to the deterministic score without a review", () => {
    const before = checks({ quality: { defects: ["CV uses stock phrases: dynamic."], letterWords: null } });
    const after = checks();
    expect(deterministicScore(before)).toBe(75);
    expect(deterministicScore(after)).toBe(80);
    expect(isImprovement(before, after)).toBe(true);
    expect(isImprovement(after, after)).toBe(false);
  });
});
