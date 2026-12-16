import { describe, expect, it } from "vitest";
import { aggregateGaps, applicationStats, weekStart, type InsightPosting } from "./insights";

const posting = (over: Partial<InsightPosting>): InsightPosting => ({
  id: Math.random().toString(36).slice(2),
  title: "Dev",
  company: "Acme",
  status: "new",
  fitScore: 60,
  jobAnalysis: { keywords: ["PHP", "Kubernetes"], skills: ["Docker"], tools: [] },
  createdAt: new Date("2026-12-10T12:00:00Z"),
  appliedAt: null,
  respondedAt: null,
  ...over,
});

describe("aggregateGaps", () => {
  it("ranks skills by how many close offers they block", () => {
    const { evaluated, gaps } = aggregateGaps(
      [
        posting({ fitScore: 70 }),
        posting({ fitScore: 30, jobAnalysis: { keywords: ["Terraform", "Kubernetes"] } }),
        posting({ fitScore: 20, jobAnalysis: { keywords: ["Terraform"] } }),
        posting({ status: "discarded", jobAnalysis: { keywords: ["Rust"] } }),
        posting({ jobAnalysis: null }),
      ],
      "Skills: PHP, Laravel",
    );
    expect(evaluated).toBe(3); // discarded and unevaluated offers do not count
    expect(gaps.map((g) => [g.term, g.offers, g.nearOffers])).toEqual([
      ["Kubernetes", 2, 1],
      ["Docker", 1, 1],
      ["Terraform", 2, 0],
    ]);
  });
});

describe("applicationStats", () => {
  it("measures response rate, fit and time to answer", () => {
    const applied = new Date("2026-12-01T00:00:00Z");
    const stats = applicationStats(
      [
        posting({ status: "applied", appliedAt: applied, fitScore: 60 }),
        posting({ status: "interview", appliedAt: applied, respondedAt: new Date("2026-12-05T00:00:00Z"), fitScore: 80 }),
        posting({ status: "rejected", appliedAt: applied, respondedAt: new Date("2026-12-03T00:00:00Z"), fitScore: 50 }),
        posting({ status: "new", fitScore: null }),
      ],
      new Date("2026-12-15T00:00:00Z"),
    );
    expect(stats).toMatchObject({
      total: 4,
      applied: 3,
      responded: 2,
      responseRate: 67,
      interviewRate: 33,
      avgFit: { all: 63, applied: 63, interview: 80 },
      medianDaysToResponse: 3,
    });
    expect(stats.weekly).toHaveLength(12);
    expect(stats.weekly.find((w) => w.week === "2026-11-30")?.applied).toBe(3);
  });

  it("starts weeks on Monday", () => {
    expect(weekStart(new Date("2026-12-13T23:00:00Z"))).toBe("2026-12-07");
    expect(weekStart(new Date("2026-12-14T00:00:00Z"))).toBe("2026-12-14");
  });
});

describe("aggregateGaps location terms", () => {
  it("skips regions and the offer's own location", () => {
    const { gaps } = aggregateGaps(
      [1, 2].map(() => posting({ location: "Remote, Colombia", jobAnalysis: { keywords: ["Latin America", "Colombia", "Go"] } })),
      "PHP",
    );
    expect(gaps.map((g) => g.term)).toEqual(["Go"]);
  });
});
