/**
 * Quality loop: turns the checks of a CV (deterministic ones plus the optional AI review) into
 * concrete fixes, and decides whether a revised version is better than the one it replaces.
 * Pure, so the decision can be tested without a model.
 */
import type { CvChecks } from "./checks";
import type { ReviewResult } from "./prompts";

export type ReviewedChecks = CvChecks & { review?: ReviewResult };

export type ImprovementIssues = { cv: string[]; letter: string[] };

const LETTER = /\b(letter|carta)\b/i;

/** Checks saved by older versions lack some lists; read them as empty. */
function normalize(checks: ReviewedChecks): ReviewedChecks {
  const keywords = checks.keywords ?? ({} as ReviewedChecks["keywords"]);
  const claims = checks.claims ?? ({} as ReviewedChecks["claims"]);
  return {
    ...checks,
    keywords: {
      matched: keywords.matched ?? [],
      unsupportedInCv: keywords.unsupportedInCv ?? [],
      missingSupported: keywords.missingSupported ?? [],
      gaps: keywords.gaps ?? [],
      score: keywords.score ?? 0,
    },
    claims: { numbers: claims.numbers ?? [], certifications: claims.certifications ?? [], years: claims.years ?? [] },
    quality: checks.quality ? { ...checks.quality, defects: checks.quality.defects ?? [] } : undefined,
    review: checks.review
      ? { ...checks.review, fixes: checks.review.fixes ?? [], fabrications: checks.review.fabrications ?? [] }
      : undefined,
  };
}

/** The fixes to ask for, split between the CV and the cover letter. */
export function improvementIssues(stored: ReviewedChecks, hasLetter: boolean): ImprovementIssues {
  const checks = normalize(stored);
  const cv: string[] = [];
  const letter: string[] = [];
  const both = (issue: string) => {
    cv.push(issue);
    if (hasLetter) letter.push(issue);
  };

  for (const term of checks.keywords.unsupportedInCv) {
    cv.push(`The CV mentions "${term}" but the candidate's data does not show it: remove it or reword without claiming it.`);
  }
  if (checks.keywords.missingSupported.length) {
    cv.push(
      `The offer asks for ${checks.keywords.missingSupported.map((term) => `"${term}"`).join(", ")} and the candidate's data supports it: show it where it is true.`,
    );
  }
  for (const value of [...checks.claims.numbers, ...checks.claims.certifications, ...checks.claims.years]) {
    both(`"${value}" is not in the candidate's data: remove it or use the real value from the data.`);
  }
  for (const defect of checks.quality?.defects ?? []) {
    if (LETTER.test(defect)) {
      if (hasLetter) letter.push(defect);
    } else cv.push(defect);
  }
  for (const fabrication of checks.review?.fabrications ?? []) both(`Unsupported claim, remove it: ${fabrication}`);
  for (const fix of checks.review?.fixes ?? []) {
    if (LETTER.test(fix)) {
      if (hasLetter) letter.push(fix);
    } else cv.push(fix);
  }
  return { cv: [...new Set(cv)], letter: [...new Set(letter)] };
}

/** Claims that are not backed by the candidate's data: they must never go up. */
export function unsupportedCount(stored: ReviewedChecks): number {
  const checks = normalize(stored);
  return (
    checks.keywords.unsupportedInCv.length +
    checks.claims.numbers.length +
    checks.claims.certifications.length +
    checks.claims.years.length +
    (checks.review?.fabrications.length ?? 0)
  );
}

/** 0-100 without a model: keyword coverage minus unsupported claims and writing defects. */
export function deterministicScore(stored: ReviewedChecks): number {
  const checks = normalize(stored);
  const penalty = 15 * (unsupportedCount(checks) - (checks.review?.fabrications.length ?? 0)) + 5 * (checks.quality?.defects.length ?? 0);
  return Math.max(0, Math.min(100, Math.round(checks.keywords.score - penalty)));
}

/**
 * The score used to compare two versions: the AI review when both have one (same judge),
 * otherwise the deterministic score.
 */
export function comparableScores(before: ReviewedChecks, after: ReviewedChecks): { before: number; after: number } {
  if (before.review && after.review) return { before: before.review.total, after: after.review.total };
  return { before: deterministicScore(before), after: deterministicScore(after) };
}

/** A revision is kept only if it scores higher and adds no unsupported claim. */
export function isImprovement(before: ReviewedChecks, after: ReviewedChecks): boolean {
  if (unsupportedCount(after) > unsupportedCount(before)) return false;
  const scores = comparableScores(before, after);
  return scores.after > scores.before;
}

/** Nothing left to fix: the loop stops. */
export const hasIssues = (issues: ImprovementIssues) => issues.cv.length + issues.letter.length > 0;
