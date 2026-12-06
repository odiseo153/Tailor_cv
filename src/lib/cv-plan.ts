import { HTMLElement, Node, NodeType, parse } from "node-html-parser";

/**
 * The CV prompt asks the model to start <head> with an alignment-plan comment:
 *   ecosystem: ...   exclude: a, b   lacking: c, d
 * The model decides those terms (any profession); this module only enforces
 * them, removing any excluded or lacking term the model still left visible.
 * No technology or skill list lives in the app, and no extra AI call is made.
 */

export interface AlignmentPlan {
  exclude: string[];
  lacking: string[];
}

const NONE = /^(?:none|ninguno|ninguna|n\/a|-|—|nada|aucun|无)$/i;
const MAX_TERM_WORDS = 4; // longer entries are descriptions, not names to strip

function terms(line: string | undefined): string[] {
  return (line ?? "")
    .split(/[,;]|\s\|\s/)
    .map((term) => term.replace(/\(.*?\)/g, "").replace(/^[\s"'*-]+|[\s"'.*]+$/g, "").trim())
    .filter((term) => term && !NONE.test(term) && term.split(/\s+/).length <= MAX_TERM_WORDS);
}

export function parseAlignmentPlan(html: string): AlignmentPlan | null {
  const comment = Array.from(html.matchAll(/<!--([\s\S]*?)-->/g))
    .map((match) => match[1])
    .find((body) => /exclude\s*:/i.test(body));
  if (!comment) return null;
  const line = (key: string) => comment.match(new RegExp(`${key}\\s*:\\s*([^\\n]*)`, "i"))?.[1];
  return { exclude: terms(line("exclude")), lacking: terms(line("lacking")) };
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
const SEPARATORS = "[,;/|·•+&]|\\by\\b|\\band\\b|\\bet\\b|\\be\\b";

function tidy(text: string): string {
  return text
    .replace(/\(\s*\)/g, "")
    .replace(/\s+(?:con|en|with|using|usando|mediante|in|avec)(?=\s+(?:para|for|que|to|y|and|pour)\b|\s*[.,;:)]|\s*$)/gi, "")
    .replace(new RegExp(`\\s*(?:${SEPARATORS})\\s*(?=[.,;:)]|$)`, "gi"), "")
    .replace(new RegExp(`^\\s*(?:${SEPARATORS})\\s*`, "gi"), "")
    .replace(/\s+([.,;:)])/g, "$1")
    .replace(/\s{2,}/g, " ");
}

/** Removes the plan's excluded and lacking terms from the visible text of the CV. */
export function enforceAlignmentPlan(html: string, plan: AlignmentPlan | null): string {
  const names = plan ? [...plan.exclude, ...plan.lacking] : [];
  if (!names.length) return html;
  // Longest first so "Oracle NetSuite" goes before "Oracle".
  const patterns = names
    .sort((a, b) => b.length - a.length)
    .map((name) => {
      const term = `(?<![\\w.#+-])${escape(name)}(?![\\w#+])`;
      // "a, TERM" drops the separator before it; a list that starts with TERM drops the one after;
      // otherwise only the term goes, so sentence punctuation survives.
      return new RegExp(`\\s*(?:${SEPARATORS})\\s*${term}|^\\s*${term}\\s*(?:(?:${SEPARATORS})\\s*)?|${term}`, "gi");
    });

  const doc = parse(html);
  const body = doc.querySelector("body");
  if (!body) return html;
  const walk = (node: Node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === NodeType.TEXT_NODE) {
        const original = child.rawText;
        let value = original;
        for (const pattern of patterns) value = value.replace(pattern, " ");
        if (value !== original) (child as unknown as { rawText: string }).rawText = tidy(value);
      } else if (child instanceof HTMLElement && !["STYLE", "SCRIPT"].includes(child.tagName)) {
        walk(child);
        if (["LI", "SPAN", "STRONG", "B", "EM"].includes(child.tagName) && !child.textContent.trim()) child.remove();
      }
    }
  };
  walk(body);
  return doc.toString();
}
