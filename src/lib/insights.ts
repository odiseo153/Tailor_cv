/**
 * Aggregates over the user's saved offers, computed in code (no AI, no cost): the skills that
 * keep blocking them and how the applications are going. Ported from job-hunt-agents
 * services/gaps.py and the tracker statistics.
 */
import { keywordReport, offerTerms } from "@/lib/pipeline/checks";

export type InsightPosting = {
  id: string;
  title: string;
  company: string | null;
  location?: string | null;
  status: string;
  fitScore: number | null;
  jobAnalysis: unknown;
  createdAt: Date;
  appliedAt: Date | null;
  respondedAt: Date | null;
};

export type GapInsight = {
  term: string;
  /** Offers that ask for it (and the candidate's data does not show it). */
  offers: number;
  /** Of those, offers scored 50+: the ones closing this gap would most likely open. */
  nearOffers: number;
  examples: { id: string; title: string; company: string | null; fitScore: number | null }[];
};

export type Insights = {
  evaluated: number;
  gaps: GapInsight[];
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

const NEAR_FIT = 50;
const WEEKS = 12;
const DAY_MS = 86_400_000;

const average = (values: number[]) => (values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null);
const ratio = (part: number, whole: number) => (whole ? Math.round((100 * part) / whole) : null);

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return Math.round(value * 10) / 10;
}

/** Monday 00:00 UTC of the week holding `date`, as YYYY-MM-DD. */
export function weekStart(date: Date): string {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

export function aggregateGaps(postings: InsightPosting[], candidateText: string, limit = 10): { evaluated: number; gaps: GapInsight[] } {
  const byTerm = new Map<string, GapInsight>();
  let evaluated = 0;
  for (const posting of postings) {
    if (posting.status === "discarded" || !posting.jobAnalysis) continue;
    evaluated++;
    const terms = offerTerms(posting.jobAnalysis as { keywords?: string[]; skills?: string[]; tools?: string[] });
    // Terms that only repeat the offer's location ("Mexico", "Remote, Colombia") are not skills.
    const where = (posting.location ?? "").toLowerCase();
    for (const term of keywordReport("", terms, candidateText).gaps.filter((t) => !where.includes(t.toLowerCase()))) {
      const key = term.toLowerCase();
      const entry = byTerm.get(key) ?? { term, offers: 0, nearOffers: 0, examples: [] };
      entry.offers++;
      if ((posting.fitScore ?? 0) >= NEAR_FIT) entry.nearOffers++;
      if (entry.examples.length < 5) {
        entry.examples.push({ id: posting.id, title: posting.title, company: posting.company, fitScore: posting.fitScore });
      }
      byTerm.set(key, entry);
    }
  }
  const gaps = [...byTerm.values()]
    .filter((gap) => gap.offers >= 2 || gap.nearOffers >= 1)
    .sort((a, b) => b.nearOffers - a.nearOffers || b.offers - a.offers || a.term.localeCompare(b.term))
    .slice(0, limit);
  return { evaluated, gaps };
}

export function applicationStats(postings: InsightPosting[], now = new Date()): Insights["stats"] {
  const byStatus: Record<string, number> = {};
  for (const posting of postings) byStatus[posting.status] = (byStatus[posting.status] ?? 0) + 1;

  const applied = postings.filter((p) => p.appliedAt || p.status === "interview" || p.status === "offer");
  const responded = applied.filter((p) => ["interview", "offer", "rejected"].includes(p.status));
  const interviews = applied.filter((p) => p.status === "interview" || p.status === "offer");
  const scores = (list: InsightPosting[]) => list.map((p) => p.fitScore).filter((s): s is number => s !== null);

  const weeks: string[] = [];
  for (let i = WEEKS - 1; i >= 0; i--) weeks.push(weekStart(new Date(now.getTime() - i * 7 * DAY_MS)));
  const weekly = weeks.map((week) => ({ week, saved: 0, applied: 0 }));
  const slot = new Map(weekly.map((entry) => [entry.week, entry]));
  for (const posting of postings) {
    const saved = slot.get(weekStart(posting.createdAt));
    if (saved) saved.saved++;
    const sent = posting.appliedAt ? slot.get(weekStart(posting.appliedAt)) : undefined;
    if (sent) sent.applied++;
  }

  return {
    total: postings.length,
    byStatus,
    applied: applied.length,
    responded: responded.length,
    responseRate: ratio(responded.length, applied.length),
    interviewRate: ratio(interviews.length, applied.length),
    avgFit: { all: average(scores(postings)), applied: average(scores(applied)), interview: average(scores(interviews)) },
    medianDaysToResponse: median(
      applied
        .filter((p) => p.appliedAt && p.respondedAt)
        .map((p) => (p.respondedAt!.getTime() - p.appliedAt!.getTime()) / DAY_MS),
    ),
    weekly,
  };
}

export function computeInsights(postings: InsightPosting[], candidateText: string, now = new Date()): Insights {
  return { ...aggregateGaps(postings, candidateText), stats: applicationStats(postings, now) };
}
