"use client";

import { Badge } from "@/components/ui/badge";

export const POSTING_STATUSES = ["new", "selected", "applied", "interview", "offer", "rejected", "discarded"] as const;
export type PostingStatus = (typeof POSTING_STATUSES)[number];

export type TaskInfo = { id: string; kind: string; state: string; error: string | null; attempts: number };

export type FitData = {
  score: number;
  verdict: "strong" | "good" | "partial" | "weak";
  summary: string;
  strengths: string[];
  gaps: string[];
  coverLetterRecommended: boolean;
  coverLetterReason: string;
  language: string;
  injectionFlags: string[];
  model: string;
  evaluatedAt: string;
};

export type Checks = {
  keywords: { matched: string[]; unsupportedInCv?: string[]; missingSupported: string[]; gaps: string[]; score: number };
  claims: { numbers: string[]; certifications: string[]; years: string[] };
  clean: boolean;
  checkedAt: string;
  review?: {
    total: number;
    scores: Record<string, number | null>;
    verdict: "send" | "fix_first" | "dont_send";
    fixes: string[];
    fabrications: string[];
  };
  reviewError?: string;
};

export type Signals = {
  liveness?: string | null;
  legitimacy?: string | null;
  legitimacyReasons?: string[];
  careerLevel?: string | null;
  logoUrl?: string | null;
  linkCheck?: { state: string; detail: string; checkedAt: string };
};

export const fitTone = (score: number | null | undefined) =>
  score == null
    ? "bg-slate-100 text-slate-600"
    : score >= 85
      ? "bg-emerald-100 text-emerald-800"
      : score >= 70
        ? "bg-sky-100 text-sky-800"
        : score >= 50
          ? "bg-amber-100 text-amber-800"
          : "bg-red-100 text-red-800";

export function FitBadge({ score }: { score: number | null | undefined }) {
  return (
    <span className={`inline-flex min-w-[3rem] justify-center rounded-full px-2.5 py-1 text-sm font-semibold ${fitTone(score)}`}>
      {score ?? "—"}
    </span>
  );
}

export function TaskBadge({ task, t }: { task: TaskInfo; t: (key: string) => string }) {
  const tone =
    task.state === "failed"
      ? "border-red-200 bg-red-50 text-red-700"
      : task.state === "running"
        ? "border-sky-200 bg-sky-50 text-sky-700"
        : "border-slate-200 bg-slate-50 text-slate-600";
  return (
    <Badge variant="outline" className={tone} title={task.error ?? undefined}>
      {t(`applications.task.${task.kind}`)} · {t(`applications.task.${task.state}`)}
    </Badge>
  );
}

/** Paragraphs of a cover letter as plain text (it is never injected as HTML). */
export function letterParagraphs(html: string | null | undefined): string[] {
  if (!html) return [];
  const decode = (text: string) =>
    text
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, "&");
  const blocks = html.match(/<p[^>]*>[\s\S]*?<\/p>/gi) ?? [html];
  return blocks.map(decode).map((p) => p.trim()).filter(Boolean);
}

export const paragraphsToLetterHtml = (text: string) =>
  text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${p.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>")}</p>`)
    .join("\n");

export async function jsonOrThrow<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error || `HTTP ${response.status}`);
  return payload as T;
}
