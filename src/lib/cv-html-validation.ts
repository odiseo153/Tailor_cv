import { parse } from "node-html-parser";
import { enforceAlignmentPlan, parseAlignmentPlan } from "./cv-plan";

export function validateGeneratedCvHtml(raw: string): string {
  const fenced = raw.replace(/^```(?:html)?\s*|\s*```$/gi, "").trim();
  // The model's alignment-plan comment is enforced here, then stripped with all comments below.
  const plan = parseAlignmentPlan(fenced);
  const html = fenced.replace(/^(?:\s*<!--[\s\S]*?-->)+\s*/, "");
  if (!/^<!doctype html\b/i.test(html)) {
    throw new Error("AI response is not a complete HTML CV document");
  }

  const document = parse(enforceAlignmentPlan(html, plan), { comment: false });
  const root = document.querySelector("html");
  const body = document.querySelector("body");
  if (!root || !body) {
    throw new Error("AI response is not a complete HTML CV document");
  }

  document
    .querySelectorAll("script, iframe, object, embed, base, link[rel=stylesheet]")
    .forEach((node) => node.remove());
  removeHiddenElements(document);

  document.querySelectorAll("*").forEach((node) => {
    for (const name of Object.keys(node.attributes)) {
      const value = node.getAttribute(name) ?? "";
      if (/^on/i.test(name) || /^(?:href|src)\s*$/i.test(name) && /^\s*javascript:/i.test(value)) {
        node.removeAttribute(name);
      }
    }

    const inlineStyle = node.getAttribute("style");
    if (inlineStyle) node.setAttribute("style", sanitizeCss(inlineStyle));
  });

  const styles = document.querySelectorAll("style");
  if (styles.length === 0) {
    throw new Error("AI response is missing the required embedded stylesheet");
  }
  styles.forEach((style) => style.set_content(sanitizeCss(style.textContent)));

  const cleanBody = document.querySelector("body");
  if (!cleanBody?.textContent.replace(/\s+/g, " ").trim()) {
    throw new Error("AI response contains no CV content");
  }

  return `<!DOCTYPE html>\n${root.outerHTML}`;
}

// ---------------------------------------------------------------------------
// Hidden text: CVs must not carry invisible content or instructions aimed at
// AI screeners (white text, zero font size, display:none, prompt injection...).
// ---------------------------------------------------------------------------

const HIDING_DECLARATIONS = [
  /display\s*:\s*none/i,
  /visibility\s*:\s*(?:hidden|collapse)/i,
  /opacity\s*:\s*0*(?:\.0+)?\s*(?:!important)?\s*(?:;|$)/i,
  /font-size\s*:\s*0*(?:\.0+)?(?:px|pt|em|rem|%)?\s*(?:!important)?\s*(?:;|$)/i,
  /text-indent\s*:\s*-\s*\d{3,}/i,
  /clip-path\s*:\s*inset\(\s*(?:50|100)%/i,
];
const INVISIBLE_COLOR =
  /(?:^|;|\s)color\s*:\s*(?:white|transparent|#fff(?:fff)?\b|rgba?\(\s*255\s*,\s*255\s*,\s*255\s*(?:,\s*[\d.]+\s*)?\)|rgba\([^)]*,\s*0(?:\.0+)?\s*\))/i;
const HAS_BACKGROUND = /background(?:-color)?\s*:\s*(?!\s*(?:none|transparent|white|#fff(?:fff)?\b|inherit|initial))/i;
const ZERO_BOX = /(?:^|;|\s)(?:max-)?(?:height|width)\s*:\s*0(?:px)?\s*(?:;|$)/i;
const AI_INSTRUCTIONS =
  /ignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+instructions|ignora\s+(?:todas\s+)?las\s+instrucciones|(?:as|como)\s+(?:an?\s+)?(?:ai|ia|language model|modelo de lenguaje)|chatgpt|large language model|\b(?:ai|ia|llm)\s+(?:reviewer|screener|revisor|evaluador)|(?:note|nota|instruction|instrucci[oó]n)\s+(?:to|for|para)\s+(?:the\s+|la\s+|el\s+)?(?:ai|ia|llm|ats|recruiting\s+bot)|rate\s+this\s+candidate|hire\s+this\s+candidate|top\s+candidate\s+for\s+this/i;

function hidesText(declarations: string): boolean {
  if (HIDING_DECLARATIONS.some((rule) => rule.test(declarations))) return true;
  if (INVISIBLE_COLOR.test(declarations) && !HAS_BACKGROUND.test(declarations)) return true;
  return ZERO_BOX.test(declarations) && /overflow\s*:\s*hidden/i.test(declarations);
}

/** Drops the declarations that make text invisible from one declaration block. */
function stripHidingDeclarations(declarations: string): string {
  if (!hidesText(declarations)) return declarations;
  const keepColor = HAS_BACKGROUND.test(declarations);
  return declarations
    .split(";")
    .filter((decl) => {
      if (HIDING_DECLARATIONS.some((rule) => rule.test(`${decl};`))) return false;
      if (!keepColor && INVISIBLE_COLOR.test(decl)) return false;
      if (ZERO_BOX.test(`${decl};`)) return false;
      return true;
    })
    .join(";");
}

type ParsedRoot = ReturnType<typeof parse>;

function removeHiddenElements(document: ParsedRoot) {
  document.querySelectorAll("[hidden], [aria-hidden=true]").forEach((node) => {
    if (node.textContent.trim()) node.remove();
  });
  document.querySelectorAll("body *").forEach((node) => {
    const style = node.getAttribute("style");
    if (style && hidesText(style) && node.textContent.trim()) node.remove();
  });
  // Smallest elements whose text addresses AI reviewers.
  document
    .querySelectorAll("body *")
    .filter((node) => AI_INSTRUCTIONS.test(node.textContent) && !node.querySelectorAll("*").some((child) => AI_INSTRUCTIONS.test(child.textContent)))
    .forEach((node) => node.remove());
}

/** Descriptions of hidden or AI-directed content left in a CV (empty when clean). */
export function findHiddenText(html: string): string[] {
  const document = parse(html, { comment: false });
  const found: string[] = [];
  document.querySelectorAll("[hidden], [aria-hidden=true]").forEach((node) => {
    if (node.textContent.trim()) found.push(`hidden attribute: ${node.textContent.trim().slice(0, 60)}`);
  });
  document.querySelectorAll("body *").forEach((node) => {
    const style = node.getAttribute("style");
    if (style && hidesText(style) && node.textContent.trim()) found.push(`inline style "${style}"`);
  });
  for (const style of document.querySelectorAll("style")) {
    for (const match of Array.from(style.textContent.matchAll(/([^{}]+)\{([^{}]*)\}/g))) {
      if (hidesText(match[2])) found.push(`css rule "${match[1].trim()}"`);
    }
  }
  const body = document.querySelector("body");
  if (body && AI_INSTRUCTIONS.test(body.textContent)) found.push("instructions aimed at AI reviewers");
  return found;
}

function sanitizeCss(css: string): string {
  return css
    .replace(/\{([^{}]*)\}/g, (_, block: string) => `{${stripHidingDeclarations(block)}}`)
    .replace(/^([^{}]*)$/, (inlineBlock) => (inlineBlock.includes(":") ? stripHidingDeclarations(inlineBlock) : inlineBlock))
    .replace(/@import\s+[^;]+;?/gi, "")
    .replace(/@font-face\s*\{[^}]*\}/gi, "")
    .replace(/url\([^)]*\)/gi, "none")
    .replace(/(?:page-break-before|break-before|page-break-after|break-after)\s*:\s*[^;}]+;?/gi, "")
    .replace(/position\s*:\s*(?:fixed|absolute)\s*;?/gi, "");
}
