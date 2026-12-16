/**
 * Deterministic checks of a generated CV against the job offer and the candidate's own data.
 * No model is involved, so they cannot be talked out of their job (ported from job-hunt-agents:
 * documents/ats.py keyword_report and domain/guardrails.py unsupported_claims).
 */

export type KeywordReport = {
  /** Offer terms present in the CV and supported by the candidate's data. */
  matched: string[];
  /** Offer terms the CV shows but the candidate's data does not: possible invention, check them. */
  unsupportedInCv: string[];
  /** Offer terms the candidate's data supports but the CV leaves out: worth adding. */
  missingSupported: string[];
  /** Offer terms the candidate's data does not show: honest gaps, not to be invented. */
  gaps: string[];
  /** Share of the supported terms that the CV shows, 0-100. */
  score: number;
};

export type ClaimCheck = {
  numbers: string[];
  certifications: string[];
  years: string[];
};

export type QualityReport = {
  /** Concrete defects to fix (stock phrases, letter length, long sentences, repeated words). */
  defects: string[];
  letterWords: number | null;
};

export type CvChecks = {
  keywords: KeywordReport;
  claims: ClaimCheck;
  /** Absent on checks saved before it existed. */
  quality?: QualityReport;
  /** True when no claim needs a look. */
  clean: boolean;
  checkedAt: string;
};

/** Visible text of an HTML document (scripts, styles and tags removed, entities decoded). */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|section)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

/** Every string in a value, joined: the candidate's data as one searchable text. */
export function flattenText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map(flattenText).join("\n");
  if (value && typeof value === "object") return Object.values(value).map(flattenText).join("\n");
  return "";
}

const fold = (text: string) =>
  ` ${text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")} `;

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whole-term match, so "Java" does not match "JavaScript" and "Go" does not match "good". */
function hasTerm(foldedText: string, term: string): boolean {
  const t = fold(term).trim();
  if (!t) return false;
  return new RegExp(`(?<![a-z0-9+#.])${escapeRegExp(t)}(?![a-z0-9+#])`).test(foldedText);
}

/** Work-arrangement words: they say how the job is done, not what the candidate knows. */
const GENERIC_TERMS = new Set([
  "remote", "remoto", "remote work", "trabajo remoto", "hybrid", "hibrido", "full-time", "full time", "part-time",
  "tiempo completo", "async", "onsite", "presencial",
  // Regions say where the job is, not a skill.
  "latam", "latin america", "latinoamerica", "america latina", "americas", "emea", "apac", "worldwide", "anywhere", "global",
]);

/** Offer terms worth checking: the analysis keywords, skills and tools, short and deduplicated. */
export function offerTerms(analysis: { keywords?: string[]; skills?: string[]; tools?: string[] } | null | undefined): string[] {
  const seen = new Map<string, string>();
  for (const term of [...(analysis?.keywords ?? []), ...(analysis?.skills ?? []), ...(analysis?.tools ?? [])]) {
    const clean = typeof term === "string" ? term.trim() : "";
    // Long phrases ("experience leading cross-functional teams") are requirements, not keywords.
    if (!clean || clean.split(/\s+/).length > 4) continue;
    const key = fold(clean).trim();
    if (GENERIC_TERMS.has(key)) continue;
    if (!seen.has(key)) seen.set(key, clean);
  }
  return [...seen.values()];
}

export function keywordReport(cvText: string, terms: string[], candidateText: string): KeywordReport {
  const cv = fold(cvText);
  const candidate = fold(candidateText);
  const matched: string[] = [];
  const unsupportedInCv: string[] = [];
  const missingSupported: string[] = [];
  const gaps: string[] = [];
  for (const term of terms) {
    const inCv = hasTerm(cv, term);
    const supported = hasTerm(candidate, term);
    if (inCv && supported) matched.push(term);
    else if (inCv) unsupportedInCv.push(term);
    else if (supported) missingSupported.push(term);
    else gaps.push(term);
  }
  const supported = matched.length + missingSupported.length;
  return {
    matched,
    unsupportedInCv,
    missingSupported,
    gaps,
    score: supported ? Math.round((100 * matched.length) / supported) : 100,
  };
}

const NUMBER_CLAIM =
  /(?<![\w/.])(\d{1,3}(?:[.,]\d+)?\s?%|\d{2,}\+?(?=\s*(?:clients|customers|engineers|people|teams|countries|accounts|services|years|months|users|projects|clientes|usuarios|personas|equipos|países|paises|proyectos|años|anos|meses)))/gi;
const CERTIFICATION =
  /\b(CKA|CKAD|CKS|KCNA|CISSP|CCSP|CISM|CISA|OSCP|CEH|AZ-\d{3}|SC-\d{3}|AWS Certified[\w ]*|Security\+|ITIL|TOGAF|PMP|CAPM|PSM|CSM|Scrum Master|GIAC\w*)\b/g;
const YEAR = /\b(19[5-9]\d|20[0-4]\d)\b/g;

const squash = (text: string) => text.toLowerCase().replace(/,/g, ".").replace(/\s+/g, "");

/** Facts in the CV (figures, certifications, years) that the candidate's data does not contain. */
export function unsupportedClaims(cvText: string, candidateText: string): ClaimCheck {
  const candidate = squash(candidateText);
  const candidateRaw = candidateText.toLowerCase();
  const numbers = new Set<string>();
  for (const match of cvText.matchAll(NUMBER_CLAIM)) {
    if (!candidate.includes(squash(match[1]))) numbers.add(match[1].trim());
  }
  const certifications = new Set<string>();
  for (const match of cvText.matchAll(CERTIFICATION)) {
    if (!candidateRaw.includes(match[1].toLowerCase())) certifications.add(match[1]);
  }
  const years = new Set<string>();
  for (const match of cvText.matchAll(YEAR)) {
    if (!candidateText.includes(match[1])) years.add(match[1]);
  }
  return {
    numbers: [...numbers].sort(),
    certifications: [...certifications].sort(),
    years: [...years].sort(),
  };
}

export function runCvChecks(
  cvHtml: string,
  analysis: { keywords?: string[]; skills?: string[]; tools?: string[] } | null | undefined,
  candidate: unknown,
  coverLetterHtml?: string | null,
): CvChecks {
  const candidateText = flattenText(candidate);
  const cvText = htmlToText(cvHtml);
  const keywords = keywordReport(cvText, offerTerms(analysis), candidateText);
  const claims = unsupportedClaims(
    [cvText, coverLetterHtml ? htmlToText(coverLetterHtml) : ""].join("\n"),
    candidateText,
  );
  return {
    keywords,
    claims,
    quality: qualityReport(cvHtml, coverLetterHtml),
    clean:
      !claims.numbers.length && !claims.certifications.length && !claims.years.length && !keywords.unsupportedInCv.length,
    checkedAt: new Date().toISOString(),
  };
}

/** Stock phrases that make a CV or letter read like a template (English and Spanish). */
const STOCK_PHRASES = [
  "i am writing to", "i am excited", "i'm excited", "passionate", "leverage", "delve", "dynamic",
  "fast-paced", "team player", "synergy", "spearheaded", "proven track record", "in today's",
  "i believe i would be a great fit", "esteemed", "tapestry", "results-driven", "go-getter",
  "think outside the box", "me dirijo a usted", "me complace", "apasionado", "apasionada",
  "proactivo", "proactiva", "trabajo en equipo", "orientado a resultados", "orientada a resultados",
  "sinergia", "dinámico", "dinámica", "amplia experiencia",
];

const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);

function stockPhrases(text: string): string[] {
  const low = text.toLowerCase();
  return STOCK_PHRASES.filter((phrase) => new RegExp(`(?<![\\p{L}])${escapeRegExp(phrase)}(?![\\p{L}])`, "u").test(low));
}

/**
 * Deterministic writing checks (ported from job-hunt-agents documents/quality.py): they name
 * concrete defects instead of a vague score, so they cannot be argued with.
 */
export function qualityReport(cvHtml: string, coverLetterHtml?: string | null): QualityReport {
  const defects: string[] = [];
  const cvText = htmlToText(cvHtml);

  const cvStock = stockPhrases(cvText);
  if (cvStock.length) defects.push(`CV uses stock phrases: ${cvStock.join(", ")}.`);

  for (const item of cvHtml.match(/<li[^>]*>[\s\S]*?<\/li>/gi) ?? []) {
    const plain = htmlToText(item).replace(/\([^)]*\)/g, " ");
    const words = (plain.match(/\b[a-záéíóúñ]{5,}\b/g) ?? []).map((w) => w.toLowerCase());
    const repeated = [...new Set(words.filter((w, i) => words.indexOf(w) !== i))];
    if (repeated.length) {
      defects.push(`Repeated word in one bullet (${repeated.join(", ")}): "${plain.slice(0, 80)}..."`);
      break;
    }
  }

  let letterWords: number | null = null;
  if (coverLetterHtml) {
    const letter = htmlToText(coverLetterHtml);
    const body = letter
      .replace(/^(dear|hello|estimad[oa]s?|hola)[^\n]*\n/i, "")
      .replace(/\n(kind regards|best regards|sincerely|saludos|atentamente|cordialmente)[\s\S]*$/i, "");
    letterWords = body.split(/\s+/).filter(Boolean).length;
    if (letterWords < 250 || letterWords > 350) defects.push(`Cover letter is ${letterWords} words; aim for 250-350.`);
    const letterStock = stockPhrases(letter);
    if (letterStock.length) defects.push(`Cover letter uses stock phrases: ${letterStock.join(", ")}.`);
    const dashes = (letter.match(/—/g) ?? []).length;
    if (dashes > 1) defects.push(`Cover letter has ${dashes} em dashes; use at most one.`);
    const long = sentences(body).filter((sentence) => sentence.split(/\s+/).length > 30);
    if (long.length) defects.push(`${long.length} sentence(s) over 30 words in the letter, e.g. "${long[0].slice(0, 90)}..."`);
  }
  return { defects, letterWords };
}

/**
 * The job description in an offer's web page. Uses the known description blocks of the big
 * job boards when present (LinkedIn, Greenhouse, Lever, Workable), else the page's main text.
 */
export function extractOfferText(html: string): string {
  const block =
    html.match(/<div[^>]*class="[^"]*show-more-less-html__markup[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<button/i)?.[1] ??
    html.match(/<div[^>]*class="[^"]*description__text[^"]*"[^>]*>([\s\S]*?)<\/section>/i)?.[1] ??
    html.match(/<div[^>]*(?:id="content"|class="[^"]*(?:job-description|posting-page|section-wrapper)[^"]*")[^>]*>([\s\S]*)/i)?.[1] ??
    html.match(/<main[^>]*>([\s\S]*?)<\/main>/i)?.[1] ??
    html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] ??
    html;
  return htmlToText(block.replace(/<(nav|header|footer|form|svg|noscript)[\s\S]*?<\/\1>/gi, " ")).slice(0, 15_000);
}
