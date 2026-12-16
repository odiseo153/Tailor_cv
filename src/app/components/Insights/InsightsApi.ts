import { requestJson } from "@/lib/client/http";
import type { PostingStatus } from "@/app/components/Applications/shared";

export type Gap = {
  term: string;
  offers: number;
  nearOffers: number;
  examples: { id: string; title: string; company: string | null; fitScore: number | null }[];
};

export type InsightsData = {
  evaluated: number;
  profileComplete: boolean;
  gaps: Gap[];
  stats: {
    total: number;
    byStatus: Record<string, number>;
    applied: number;
    responded: number;
    responseRate: number | null;
    interviewRate: number | null;
    avgFit: { all: number | null; applied: number | null; interview: number | null };
    medianDaysToResponse: number | null;
    weekly: { week: string; saved: number; applied: number }[];
  };
};

export type PlanItem = { skill: string; why: string; steps: string[]; proof: string; weeks: number };

/** Calls for the insights page: statistics, blocking skills and the AI learning plan. */
export class InsightsApi {
  static get() {
    return requestJson<InsightsData>("/api/insights");
  }

  static learningPlan(gaps: { term: string; offers: number }[], language: string) {
    return requestJson<{ plan: { items: PlanItem[] } }>("/api/insights/plan", { method: "POST", body: { gaps, language } }).then(
      (result) => result.plan.items,
    );
  }
}
