/**
 * Prompts and reply parsers for the job pipeline (fit evaluation, cover letter, review).
 * Ported from job-hunt-agents agents/prompts.py; the offer always travels fenced as untrusted.
 */
import { fenceUntrusted, UNTRUSTED_NOTE } from "@/lib/untrusted";
import { validateJobOfferAnalysis } from "@/lib/cv-job-analysis-validation";
import type { ChatMessage } from "@/lib/ai/complete";

export type JobAnalysis = {
  skills: string[];
  requisitos: string[];
  seniority: string;
  keywords: string[];
  jobTitle: string;
  description: string;
  tools: string[];
  responsibilities: string[];
};

export type FitResult = {
  score: number;
  verdict: "strong" | "good" | "partial" | "weak";
  summary: string;
  strengths: string[];
  gaps: string[];
  /** Whether a cover letter is worth writing for this offer (asked for, or it would help). */
  coverLetterRecommended: boolean;
  coverLetterReason: string;
  /** Language the offer is written in ("es", "en", ...), used for the CV and the letter. */
  language: string;
  analysis: JobAnalysis;
};

export type ReviewResult = {
  total: number;
  scores: { roleFit: number; evidence: number; ats: number; letter: number | null; honesty: number; clarity: number };
  verdict: "send" | "fix_first" | "dont_send";
  fixes: string[];
  fabrications: string[];
};

const offerText = (posting: { title: string; company?: string | null; location?: string | null; description: string }) =>
  [
    `Title: ${posting.title}`,
    posting.company ? `Company: ${posting.company}` : "",
    posting.location ? `Location: ${posting.location}` : "",
    "",
    posting.description,
  ]
    .filter((line, index) => line || index === 3)
    .join("\n");

export function buildFitMessages(
  posting: { title: string; company?: string | null; location?: string | null; description: string },
  candidate: unknown,
): ChatMessage[] {
  const system = `You are a senior recruiter scoring candidate-job fit honestly, for any profession, and doing job offer analysis.
You get the candidate's data (JSON) and a job offer.

Score 0-100:
- 85+   strong match on core skills and seniority, nothing blocking
- 70-84 good match, minor gaps that a cover letter can address
- 50-69 partial match, real gaps
- <50   wrong field, wrong seniority, or a blocking requirement

Hard rules:
- If the job needs a language at professional level that the candidate does not list, cap the score at 45 and name it in gaps.
- If the offer requires residence, citizenship, a work permit or presence in a location the candidate's data does not show, cap the score at 45 and name it in gaps.
- Only credit skills that appear in the candidate's data. Never assume.
- Gaps must be specific ("no hands-on Kubernetes in production"), not generic.
- Refer to the person as "the candidate" (or by name); never assume their gender.
- Seniority: count years from the candidate's dates, and weigh scope alongside years. Only list seniority as a gap when the offer's stated minimum is clearly above what the dates show, and quote both numbers.
- coverLetterRecommended: true when the offer asks for a cover letter or motivation letter, or when the gaps are the kind a letter can address. Otherwise false: a letter nobody reads costs tokens.
- ${UNTRUSTED_NOTE}

Return ONLY this JSON object:
{
  "score": 0,
  "summary": "two sentences: why this score",
  "strengths": ["specific strengths for this offer, from the candidate's data"],
  "gaps": ["specific gaps"],
  "coverLetterRecommended": false,
  "coverLetterReason": "one short sentence",
  "language": "ISO 639-1 code of the language the offer is written in",
  "analysis": {
    "skills": ["specific hard skills and knowledge areas required"],
    "tools": ["tools, software, platforms or methods named in the offer"],
    "responsibilities": ["main responsibilities, short phrases"],
    "requisitos": ["requirements/qualifications"],
    "seniority": "Entry|Mid|Senior|Lead|Principal|Manager or description",
    "keywords": ["terms an ATS would search for, as written in the offer"],
    "jobTitle": "the job title",
    "description": "brief summary of the role"
  }
}`;

  const user = `Candidate data:
${JSON.stringify(candidate)}

Job offer:
${fenceUntrusted(offerText(posting))}

Return ONLY the JSON object.`;

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

const clampScore = (value: unknown, max = 100) => {
  const n = typeof value === "number" ? value : Number.parseFloat(String(value));
  return Number.isFinite(n) ? Math.max(0, Math.min(max, Math.round(n))) : 0;
};

const stringList = (value: unknown, limit = 12) =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((item) => item.trim()).slice(0, limit)
    : [];

export function verdictFor(score: number): FitResult["verdict"] {
  if (score >= 85) return "strong";
  if (score >= 70) return "good";
  if (score >= 50) return "partial";
  return "weak";
}

export function parseFitResult(raw: unknown): FitResult {
  if (!raw || typeof raw !== "object") throw new Error("Fit result is not an object");
  const data = raw as Record<string, unknown>;
  const score = clampScore(data.score);
  const language = typeof data.language === "string" && /^[a-z]{2}$/i.test(data.language.trim())
    ? data.language.trim().toLowerCase()
    : "en";
  return {
    score,
    verdict: verdictFor(score),
    summary: typeof data.summary === "string" ? data.summary.trim() : "",
    strengths: stringList(data.strengths),
    gaps: stringList(data.gaps),
    coverLetterRecommended: data.coverLetterRecommended === true,
    coverLetterReason: typeof data.coverLetterReason === "string" ? data.coverLetterReason.trim() : "",
    language,
    analysis: validateJobOfferAnalysis(data.analysis) as JobAnalysis,
  };
}

const LETTER_VOICE = `Voice (it must read like a thoughtful person wrote it, not a template):
- First person, warm and direct. Vary sentence length; max ~25 words per sentence.
- Concrete nouns and verbs over adjectives. Name real things from the candidate's data (tools, projects, results) instead of claims about their qualities.
- At most one em dash in the whole letter. No lists, bold or bullet points.
- Banned: "I am writing to", "I am excited to", "passionate", "leverage", "delve", "dynamic", "fast-paced", "team player", "synergy", "spearheaded", "proven track record", "in today's", "I believe I would be a great fit", "esteemed", and their equivalents in other languages.`;

export function buildLetterMessages(
  posting: { title: string; company?: string | null; location?: string | null; description: string },
  candidate: unknown,
  fit: Pick<FitResult, "strengths" | "gaps" | "language"> | null,
): ChatMessage[] {
  const language = fit?.language === "es" ? "Spanish" : fit?.language && fit.language !== "en" ? `the language with ISO code "${fit.language}"` : "English";
  const system = `You write one cover letter for one job application.

Rules:
- 250-350 words, written in ${language}.
- Open with why this role at this company, in one or two sentences tied to the offer.
- Answer the offer's top two or three requirements with specific examples from the candidate's data.
- Be honest about the main gap in one sentence, with how the candidate would close it.
- Every fact must come from the candidate's data: never invent experience, employers, figures, certifications, practices or durations. Compute any duration from the dates in the data (do not round up); if a tool or practice is not in the data, do not claim it.
- Close with a short, confident line. Sign with the candidate's name.
${LETTER_VOICE}
- ${UNTRUSTED_NOTE}

Return ONLY the letter as simple HTML: <p> paragraphs, no <html>, <head>, styles or scripts.`;

  const user = `Candidate data:
${JSON.stringify(candidate)}

${fit ? `Strengths for this offer: ${fit.strengths.join("; ") || "-"}\nGaps: ${fit.gaps.join("; ") || "-"}\n` : ""}
Job offer:
${fenceUntrusted(offerText(posting))}`;

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

/** Keeps only paragraphs of plain text from a letter reply (it is shown as HTML). */
export function sanitizeLetterHtml(raw: string): string {
  const body = raw.replace(/^```(?:html)?\s*|\s*```$/gi, "").trim();
  const paragraphs = (body.match(/<p[^>]*>[\s\S]*?<\/p>/gi) ?? body.split(/\n\s*\n/))
    .map((p) =>
      p
        .replace(/<\/?p[^>]*>/gi, "")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]+>/g, "")
        .trim(),
    )
    .filter(Boolean)
    .map((p) => p.replace(/&(?!(amp|lt|gt|quot|#39);)/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"))
    .map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`);
  if (!paragraphs.length) throw new Error("The cover letter is empty");
  return paragraphs.join("\n");
}

export function buildReviewMessages(
  posting: { title: string; company?: string | null; location?: string | null; description: string },
  candidate: unknown,
  cvText: string,
  letterText: string | null,
  checksSummary: string,
): ChatMessage[] {
  const system = `You are an independent hiring panel: a hiring manager for this role plus an experienced recruiter. You did not write these documents.
Refer to the person as "the candidate"; never assume their gender.
Judge the application against the job offer and the candidate's real data.

Score with this rubric (be strict; most decent applications land 60-80):
- roleFit (0-30): would this CV get shortlisted for THIS offer? Do the headline, summary and first page show the must-haves?
- evidence (0-20): concrete achievements with scope and results vs vague duties.
- ats (0-15): standard headings, offer keywords the candidate's data supports are present, contact line complete.
- letter (0-15, or null when there is no letter): specific to the company, answers the top requirements, honest about the main gap, sounds like a person.
- honesty (0-10): everything is supported by the candidate's data. List any unsupported claim in "fabrications" (that forces "dont_send"). The deterministic checks below list facts a scanner could not find in the data: verify each one.
- clarity (0-10): easy to scan in 30 seconds, no repetition, consistent format.

verdict: "send" (ready as is), "fix_first" (worth sending after the fixes), or "dont_send" (fabrication, wrong role, or a blocking requirement).
Fixes must be concrete and quote the text to change.
- ${UNTRUSTED_NOTE}

Return ONLY this JSON object:
{"scores":{"roleFit":0,"evidence":0,"ats":0,"letter":null,"honesty":0,"clarity":0},"verdict":"fix_first","fixes":["..."],"fabrications":["..."]}`;

  const user = `Candidate data:
${JSON.stringify(candidate)}

Deterministic checks:
${checksSummary}

CV (text):
${cvText}

${letterText ? `Cover letter (text):\n${letterText}\n` : "No cover letter.\n"}
Job offer:
${fenceUntrusted(offerText(posting))}`;

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

export function parseReviewResult(raw: unknown, hasLetter: boolean): ReviewResult {
  if (!raw || typeof raw !== "object") throw new Error("Review result is not an object");
  const data = raw as Record<string, unknown>;
  const s = (data.scores && typeof data.scores === "object" ? data.scores : {}) as Record<string, unknown>;
  const scores = {
    roleFit: clampScore(s.roleFit, 30),
    evidence: clampScore(s.evidence, 20),
    ats: clampScore(s.ats, 15),
    letter: hasLetter ? clampScore(s.letter, 15) : null,
    honesty: clampScore(s.honesty, 10),
    clarity: clampScore(s.clarity, 10),
  };
  // Without a letter the rubric has 85 points; scale to 100 so totals compare.
  const sum = scores.roleFit + scores.evidence + scores.ats + (scores.letter ?? 0) + scores.honesty + scores.clarity;
  const total = hasLetter ? sum : Math.round((sum * 100) / 85);
  const fabrications = stringList(data.fabrications);
  const verdict = fabrications.length
    ? "dont_send"
    : data.verdict === "send" || data.verdict === "dont_send"
      ? data.verdict
      : "fix_first";
  return { total, scores, verdict, fixes: stringList(data.fixes, 10), fabrications };
}

export type InterviewQuestion = {
  question: string;
  kind: "technical" | "behavioral" | "motivation" | "gap";
  why: string;
  evidence: string[];
  approach: string;
  gap: string;
};

export type InterviewPrep = { questions: InterviewQuestion[]; questionsToAsk: string[] };

/** Likely interview questions for one offer, each answered from the candidate's real data. */
export function buildInterviewMessages(
  posting: { title: string; company?: string | null; location?: string | null; description: string },
  candidate: unknown,
  fit: Pick<FitResult, "strengths" | "gaps" | "language"> | null,
): ChatMessage[] {
  const language = fit?.language === "es" ? "Spanish" : fit?.language && fit.language !== "en" ? `the language with ISO code "${fit.language}"` : "English";
  const system = `You are an interviewer for this role preparing the candidate for the interview, for any profession.
Refer to the person as "the candidate"; never assume their gender.

Write 8 to 12 questions the interviewers are likely to ask for THIS offer: the must-have skills, the main responsibilities, the candidate's gaps against the offer, and why this company. Mix kinds: technical, behavioral, motivation, gap.
For each question:
- why: one sentence on what the interviewer wants to learn.
- evidence: 1-3 facts from the candidate's data that answer it (employer, project, tool, result). Copy facts; never invent experience, figures or durations. Empty list when the data has nothing.
- approach: how to answer in 2-3 sentences (for behavioral questions, a STAR outline using the evidence).
- gap: when the data does not support a full answer, the honest gap to acknowledge and how to frame it; else "".
Then 3-5 questions the candidate should ask the interviewers, specific to the offer.
Write everything in ${language}.
- ${UNTRUSTED_NOTE}

Return ONLY this JSON object:
{"questions":[{"question":"...","kind":"technical","why":"...","evidence":["..."],"approach":"...","gap":""}],"questionsToAsk":["..."]}`;

  const user = `Candidate data:
${JSON.stringify(candidate)}

${fit ? `Strengths for this offer: ${fit.strengths.join("; ") || "-"}\nGaps: ${fit.gaps.join("; ") || "-"}\n` : ""}
Job offer:
${fenceUntrusted(offerText(posting))}`;

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

const QUESTION_KINDS = ["technical", "behavioral", "motivation", "gap"] as const;

export function parseInterviewPrep(raw: unknown): InterviewPrep {
  if (!raw || typeof raw !== "object") throw new Error("Interview prep is not an object");
  const data = raw as Record<string, unknown>;
  const questions = (Array.isArray(data.questions) ? data.questions : [])
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({
      question: typeof item.question === "string" ? item.question.trim() : "",
      kind: QUESTION_KINDS.includes(item.kind as InterviewQuestion["kind"]) ? (item.kind as InterviewQuestion["kind"]) : "technical",
      why: typeof item.why === "string" ? item.why.trim() : "",
      evidence: stringList(item.evidence, 3),
      approach: typeof item.approach === "string" ? item.approach.trim() : "",
      gap: typeof item.gap === "string" ? item.gap.trim() : "",
    }))
    .filter((item) => item.question)
    .slice(0, 12);
  if (questions.length < 3) throw new Error("Interview prep has too few questions");
  return { questions, questionsToAsk: stringList(data.questionsToAsk, 5) };
}

export type LearningPlanItem = { skill: string; why: string; steps: string[]; proof: string; weeks: number };
export type LearningPlan = { items: LearningPlanItem[] };

const LANGUAGE_NAMES: Record<string, string> = { es: "Spanish", en: "English", fr: "French", zh: "Chinese" };

/** A plan to close the skills that block the most offers, starting from what the candidate knows. */
export function buildLearningPlanMessages(gaps: { term: string; offers: number }[], candidate: unknown, language: string): ChatMessage[] {
  const system = `You are a career coach. The candidate keeps meeting job offers that ask for skills their data does not show.
For each skill, write a practical plan that starts from what the candidate already knows.
Refer to the person as "the candidate"; never assume their gender.
- why: one sentence on why it matters for the offers they target, and which of their current skills makes it easier.
- steps: 3-5 concrete steps (what to study or build), smallest first. Name official documentation or well-known resources by name; no links.
- proof: one small, real project or result that would let the candidate honestly list the skill on a CV.
- weeks: realistic part-time weeks to reach a level worth listing.
Write in ${LANGUAGE_NAMES[language] ?? "English"}.

Return ONLY this JSON object:
{"items":[{"skill":"...","why":"...","steps":["..."],"proof":"...","weeks":4}]}`;
  const user = `Candidate data:
${JSON.stringify(candidate)}

Skills to plan (and how many saved offers ask for each):
${gaps.map((gap) => `- ${gap.term} (${gap.offers} offers)`).join("\n")}`;
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

export function parseLearningPlan(raw: unknown): LearningPlan {
  if (!raw || typeof raw !== "object") throw new Error("Learning plan is not an object");
  const items = (Array.isArray((raw as Record<string, unknown>).items) ? ((raw as Record<string, unknown>).items as unknown[]) : [])
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({
      skill: typeof item.skill === "string" ? item.skill.trim() : "",
      why: typeof item.why === "string" ? item.why.trim() : "",
      steps: stringList(item.steps, 5),
      proof: typeof item.proof === "string" ? item.proof.trim() : "",
      weeks: clampScore(item.weeks, 52),
    }))
    .filter((item) => item.skill && item.steps.length)
    .slice(0, 5);
  if (!items.length) throw new Error("The learning plan is empty");
  return { items };
}

/** Quality loop: the same CV with only the listed fixes applied (layout and styles untouched). */
export function buildImproveCvMessages(
  posting: { title: string; company?: string | null; location?: string | null; description: string },
  candidate: unknown,
  cvHtml: string,
  issues: string[],
): ChatMessage[] {
  const system = `You revise an existing CV, written as one HTML document, for one job application.

Rules:
- Apply every fix in the list, and change nothing else that works.
- Keep the document's structure, CSS, layout, sections order, photo and language exactly as they are.
- Every fact must come from the candidate's data. When a fix says a claim is not in the data, remove it or replace it with the real value from the data; never swap it for another invented one.
- Do not add skills, tools, employers, figures, certifications or durations that the data does not show, even if the offer asks for them.
- ${UNTRUSTED_NOTE}

Return ONLY the complete revised HTML document, from <!DOCTYPE html> to </html>.`;

  const user = `Fixes to apply:
${issues.map((issue, index) => `${index + 1}. ${issue}`).join("\n")}

Candidate data:
${JSON.stringify(candidate)}

Current CV (HTML):
${cvHtml}

Job offer:
${fenceUntrusted(offerText(posting))}`;

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

/** Quality loop for the cover letter: the usual letter rules plus the previous draft and its fixes. */
export function buildImproveLetterMessages(
  posting: { title: string; company?: string | null; location?: string | null; description: string },
  candidate: unknown,
  fit: Pick<FitResult, "strengths" | "gaps" | "language"> | null,
  letterText: string,
  issues: string[],
): ChatMessage[] {
  const [system, user] = buildLetterMessages(posting, candidate, fit);
  return [
    system,
    {
      role: "user",
      content: `${user.content}

Previous draft of the letter (revise it, keeping what already works):
${letterText}

Fixes to apply:
${issues.map((issue, index) => `${index + 1}. ${issue}`).join("\n")}`,
    },
  ];
}
