import "server-only";

import type { JobPosting, Prisma, Task } from "@prisma/client";
import { prisma } from "@/lib/utils";
import { completeChat, parseJsonReply, pipelineModel } from "@/lib/ai/complete";
import { validateGeneratedCvHtml } from "@/lib/cv-html-validation";
import { detectInjection } from "@/lib/untrusted";
import { SUPPORTED_LANGUAGES } from "@/app/utils/language-helper";
import { buildGenerateCVSystemPrompt, buildGenerateCVUserPrompt } from "@/app/utils/cv-prompts";
import { loadCandidate, PermanentError } from "./candidate";
import { extractOfferText, htmlToText, runCvChecks, type CvChecks } from "./checks";
import { fetchPublicPage } from "@/lib/safe-fetch";
import {
  buildFitMessages,
  buildImproveCvMessages,
  buildImproveLetterMessages,
  buildInterviewMessages,
  buildLetterMessages,
  buildReviewMessages,
  parseFitResult,
  parseInterviewPrep,
  parseReviewResult,
  sanitizeLetterHtml,
  type FitResult,
  type InterviewPrep,
  type JobAnalysis,
  type ReviewResult,
} from "./prompts";
import { comparableScores, hasIssues, improvementIssues, isImprovement } from "./improve";
import { enqueue, type AnalyzePayload, type GeneratePayload, type ImprovePayload, type LetterPayload } from "./tasks";

/** What the UI reads from JobPosting.fitData (the offer analysis is stored apart, in jobAnalysis). */
export type StoredFit = Omit<FitResult, "analysis"> & { injectionFlags: string[]; model: string; evaluatedAt: string };
export type ImproveAttempt = { at: string; rounds: number; kept: boolean; before: number; after: number; newCvId: string | null };
export type StoredChecks = CvChecks & {
  review?: ReviewResult;
  reviewError?: string;
  /** Result of the last quality-loop run on this version. */
  improveAttempt?: ImproveAttempt;
  /** The version this one was improved from. */
  improvedFrom?: string;
};

async function ownedPosting(task: Task): Promise<JobPosting> {
  if (!task.jobPostingId) throw new PermanentError("The task has no job posting");
  const posting = await prisma.jobPosting.findFirst({ where: { id: task.jobPostingId, userId: task.userId } });
  if (!posting) throw new PermanentError("The job posting no longer exists");
  return posting;
}

/** Offers saved without a description get it from their page before anything reads them. */
async function ensureDescription(posting: JobPosting): Promise<JobPosting> {
  if (posting.description.trim().length >= 200) return posting;
  let text = "";
  try {
    const page = await fetchPublicPage(posting.url, 15_000);
    if (page.status >= 200 && page.status < 300) text = extractOfferText(page.text);
  } catch {
    // Reported below as a missing description.
  }
  if (text.length < 200) {
    if (posting.description.trim().length >= 20) return posting;
    throw new PermanentError("The offer has no description and its page could not be read. Open the offer to check it.");
  }
  return prisma.jobPosting.update({ where: { id: posting.id }, data: { description: text } });
}

async function evaluatePosting(original: JobPosting, candidate: unknown) {
  const posting = await ensureDescription(original);
  const model = pipelineModel("evaluate");
  let fit: FitResult | null = null;
  const reply = await completeChat(buildFitMessages(posting, candidate), {
    ...model,
    maxTokens: 3000,
    validate: (content) => {
      fit = parseFitResult(parseJsonReply(content));
      return content;
    },
  });
  const result = fit as unknown as FitResult;
  const { analysis, ...rest } = result;
  const stored: StoredFit = {
    ...rest,
    injectionFlags: detectInjection(posting.description),
    model: `${reply.provider}:${reply.model}`,
    evaluatedAt: new Date().toISOString(),
  };
  return prisma.jobPosting.update({
    where: { id: posting.id },
    data: {
      fitScore: result.score,
      fitData: stored as unknown as Prisma.InputJsonValue,
      jobAnalysis: analysis as unknown as Prisma.InputJsonValue,
      // The model's suggestion, only while the user has not chosen (a posting still "new").
      ...(posting.status === "new" ? { wantsCoverLetter: result.coverLetterRecommended } : {}),
    },
  });
}

export async function runEvaluate(task: Task) {
  const posting = await ownedPosting(task);
  const { profile } = await loadCandidate(task.userId);
  await evaluatePosting(posting, profile);
}

async function templateHtml(userId: string, templateId?: string | null): Promise<{ id: string | null; html: string }> {
  const template = await prisma.cv_templates.findFirst({
    where: templateId
      ? { id: templateId, OR: [{ authorId: null }, { authorId: userId }] }
      : { is_default: true, authorId: null },
    select: { id: true, template_html: true },
  });
  if (!template && templateId) throw new PermanentError("The chosen template is not available");
  return { id: template?.id ?? null, html: template?.template_html ?? "" };
}

export async function runGenerate(task: Task) {
  let posting = await ownedPosting(task);
  const payload = (task.payload ?? {}) as GeneratePayload;
  const { profile, photo } = await loadCandidate(task.userId);

  if (!posting.jobAnalysis) posting = await evaluatePosting(posting, profile);
  const analysis = posting.jobAnalysis as unknown as JobAnalysis;
  const fit = posting.fitData as unknown as StoredFit | null;
  const language = fit?.language && fit.language in SUPPORTED_LANGUAGES ? fit.language : "en";
  const template = await templateHtml(task.userId, payload.templateId);
  const offerText = `${posting.title}${posting.company ? ` — ${posting.company}` : ""}\n\n${posting.description}`;

  const cv = await completeChat(
    [
      {
        role: "system",
        content: buildGenerateCVSystemPrompt({ cssFramework: "CSS", language, foto: photo, demoMode: false }),
      },
      {
        role: "user",
        content: buildGenerateCVUserPrompt({
          cssFramework: "CSS",
          ofertaTexto: offerText,
          infoCV: profile,
          language,
          plantilla: template.html,
          jobOfferData: analysis,
          demoMode: false,
        }),
      },
    ],
    { ...pipelineModel("generate"), validate: validateGeneratedCvHtml },
  );

  let coverLetterHtml: string | null = null;
  if (posting.wantsCoverLetter) {
    const letter = await completeChat(buildLetterMessages(posting, profile, fit), {
      ...pipelineModel("generate"),
      maxTokens: 2000,
      validate: sanitizeLetterHtml,
    });
    coverLetterHtml = letter.content;
  }

  const saved = await prisma.cv_histories.create({
    data: {
      userId: task.userId,
      html_data: cv.content,
      offer: offerText,
      cv_template_id: template.id,
      jobPostingId: posting.id,
      coverLetterHtml,
    },
    select: { id: true },
  });
  await enqueue(task.userId, "analyze", [posting.id], { cvId: saved.id } satisfies AnalyzePayload);
}

/** Writes the cover letter for a CV generated without one, then checks the pair again. */
export async function runLetter(task: Task) {
  const posting = await ownedPosting(task);
  const { cvId } = (task.payload ?? {}) as LetterPayload;
  const cv = await prisma.cv_histories.findFirst({
    where: { id: cvId, userId: task.userId, jobPostingId: posting.id },
    select: { id: true, coverLetterHtml: true },
  });
  if (!cv) throw new PermanentError("The CV no longer exists");
  if (cv.coverLetterHtml) return;

  const { profile } = await loadCandidate(task.userId);
  const fit = posting.fitData as unknown as StoredFit | null;
  const letter = await completeChat(buildLetterMessages(posting, profile, fit), {
    ...pipelineModel("generate"),
    maxTokens: 2000,
    validate: sanitizeLetterHtml,
  });
  await prisma.cv_histories.update({ where: { id: cv.id }, data: { coverLetterHtml: letter.content } });
  await prisma.jobPosting.update({ where: { id: posting.id }, data: { wantsCoverLetter: true } });
  await enqueue(task.userId, "analyze", [posting.id], { cvId: cv.id } satisfies AnalyzePayload);
}

const checksSummary = (checks: CvChecks) =>
  [
    `Offer keywords in the CV that the data does not show (possible invention): ${checks.keywords.unsupportedInCv.join(", ") || "none"}`,
    `Keywords supported by the data but missing from the CV: ${checks.keywords.missingSupported.join(", ") || "none"}`,
    `Offer keywords the data does not show (must not be claimed): ${checks.keywords.gaps.join(", ") || "none"}`,
    `Figures not found in the data: ${checks.claims.numbers.join(", ") || "none"}`,
    `Certifications not found in the data: ${checks.claims.certifications.join(", ") || "none"}`,
    `Years not found in the data: ${checks.claims.years.join(", ") || "none"}`,
    `Writing defects: ${checks.quality?.defects.join(" ") || "none"}`,
  ].join("\n");

/** Deterministic checks of a CV (and letter), plus the AI review when the user turned it on. */
async function assessCv(
  posting: JobPosting,
  profile: unknown,
  aiReview: boolean,
  cvHtml: string,
  coverLetterHtml: string | null,
): Promise<StoredChecks> {
  const checks: StoredChecks = runCvChecks(cvHtml, posting.jobAnalysis as unknown as JobAnalysis | null, profile, coverLetterHtml);
  if (!aiReview) return checks;
  try {
    const hasLetter = Boolean(coverLetterHtml);
    let review: ReviewResult | null = null;
    await completeChat(
      buildReviewMessages(
        posting,
        profile,
        htmlToText(cvHtml),
        coverLetterHtml ? htmlToText(coverLetterHtml) : null,
        checksSummary(checks),
      ),
      {
        ...pipelineModel("review"),
        maxTokens: 2500,
        validate: (content) => {
          review = parseReviewResult(parseJsonReply(content), hasLetter);
          return content;
        },
      },
    );
    checks.review = review ?? undefined;
  } catch (error) {
    // The deterministic checks still count; the review is optional.
    checks.reviewError = error instanceof Error ? error.message : String(error);
  }
  return checks;
}

export async function runAnalyze(task: Task) {
  const posting = await ownedPosting(task);
  const { cvId } = (task.payload ?? {}) as AnalyzePayload;
  const cv = await prisma.cv_histories.findFirst({
    where: { id: cvId, userId: task.userId },
    select: { id: true, html_data: true, coverLetterHtml: true },
  });
  if (!cv) throw new PermanentError("The CV no longer exists");
  const { profile, aiReview } = await loadCandidate(task.userId);
  const checks = await assessCv(posting, profile, aiReview, cv.html_data, cv.coverLetterHtml);
  await prisma.cv_histories.update({
    where: { id: cv.id },
    data: { checks: checks as unknown as Prisma.InputJsonValue },
  });
}

/** Rounds of revise-and-check per request; each one costs a CV call, a letter call and a review. */
const IMPROVE_ROUNDS = 2;

/**
 * Quality loop: revises the CV (and letter) with the fixes its checks found, checks the result
 * again and keeps it as a new version only if it is better. Stops when nothing is left to fix,
 * a round brings no gain, or after IMPROVE_ROUNDS.
 */
export async function runImprove(task: Task) {
  const posting = await ownedPosting(task);
  const { cvId } = (task.payload ?? {}) as ImprovePayload;
  const original = await prisma.cv_histories.findFirst({
    where: { id: cvId, userId: task.userId, jobPostingId: posting.id },
    select: { id: true, html_data: true, coverLetterHtml: true, checks: true, cv_template_id: true, offer: true },
  });
  if (!original) throw new PermanentError("The CV no longer exists");
  const { profile, aiReview } = await loadCandidate(task.userId);
  const fit = posting.fitData as unknown as StoredFit | null;

  const originalChecks =
    (original.checks as unknown as StoredChecks | null) ??
    (await assessCv(posting, profile, aiReview, original.html_data, original.coverLetterHtml));
  let best = { html: original.html_data, letter: original.coverLetterHtml, checks: originalChecks };
  let rounds = 0;

  while (rounds < IMPROVE_ROUNDS) {
    const issues = improvementIssues(best.checks, Boolean(best.letter));
    if (!hasIssues(issues)) break;
    rounds++;

    const html = issues.cv.length
      ? (
          await completeChat(buildImproveCvMessages(posting, profile, best.html, issues.cv), {
            ...pipelineModel("improve"),
            validate: validateGeneratedCvHtml,
          })
        ).content
      : best.html;
    const letter =
      best.letter && issues.letter.length
        ? (
            await completeChat(buildImproveLetterMessages(posting, profile, fit, htmlToText(best.letter), issues.letter), {
              ...pipelineModel("improve"),
              maxTokens: 2000,
              validate: sanitizeLetterHtml,
            })
          ).content
        : best.letter;

    const checks = await assessCv(posting, profile, aiReview, html, letter);
    if (!isImprovement(best.checks, checks)) break;
    best = { html, letter, checks };
  }

  const kept = best.html !== original.html_data || best.letter !== original.coverLetterHtml;
  const scores = comparableScores(originalChecks, best.checks);
  let newCvId: string | null = null;
  if (kept) {
    const saved = await prisma.cv_histories.create({
      data: {
        userId: task.userId,
        html_data: best.html,
        offer: original.offer,
        cv_template_id: original.cv_template_id,
        jobPostingId: posting.id,
        coverLetterHtml: best.letter,
        checks: { ...best.checks, improvedFrom: original.id } as unknown as Prisma.InputJsonValue,
      },
      select: { id: true },
    });
    newCvId = saved.id;
  }

  // The outcome stays on the version that was improved, so the UI can say what happened.
  const attempt: ImproveAttempt = {
    at: new Date().toISOString(),
    rounds,
    kept,
    before: scores.before,
    after: scores.after,
    newCvId,
  };
  await prisma.cv_histories.update({
    where: { id: original.id },
    data: { checks: { ...originalChecks, improveAttempt: attempt } as unknown as Prisma.InputJsonValue },
  });
}

export type StoredInterviewPrep = InterviewPrep & { model: string; generatedAt: string };

export async function runInterview(task: Task) {
  let posting = await ownedPosting(task);
  const { profile } = await loadCandidate(task.userId);
  if (!posting.fitData) posting = await evaluatePosting(posting, profile);
  const fit = posting.fitData as unknown as StoredFit | null;

  let prep: InterviewPrep | null = null;
  const reply = await completeChat(buildInterviewMessages(posting, profile, fit), {
    ...pipelineModel("interview"),
    maxTokens: 6000,
    validate: (content) => {
      prep = parseInterviewPrep(parseJsonReply(content));
      return content;
    },
  });
  const stored: StoredInterviewPrep = {
    ...(prep as unknown as InterviewPrep),
    model: `${reply.provider}:${reply.model}`,
    generatedAt: new Date().toISOString(),
  };
  await prisma.jobPosting.update({
    where: { id: posting.id },
    data: { interviewPrep: stored as unknown as Prisma.InputJsonValue },
  });
}

export const HANDLERS: Record<string, (task: Task) => Promise<void>> = {
  evaluate: runEvaluate,
  generate: runGenerate,
  letter: runLetter,
  improve: runImprove,
  analyze: runAnalyze,
  interview: runInterview,
};
