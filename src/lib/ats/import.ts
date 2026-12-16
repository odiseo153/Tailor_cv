import "server-only";

import { fetchPublicPage } from "@/lib/safe-fetch";
import { extractOfferText } from "@/lib/pipeline/checks";
import { detectAtsJob, feedUrl, pageTitle, parseAtsJob, parseJsonLdJob, type ImportedJob } from "./boards";

const FEED_MAX_CHARS = 8_000_000; // whole boards (Ashby, Workable, Recruitee) carry every description

/**
 * Reads an offer from its link: the ATS's official feed when the link is on a known ATS, else the
 * page's structured data, else its main text. Every request goes through the SSRF guard.
 */
export async function importJobFromUrl(url: string): Promise<ImportedJob> {
  const ref = detectAtsJob(url);
  if (ref) {
    const feed = await fetchPublicPage(feedUrl(ref), 20_000, FEED_MAX_CHARS);
    if (feed.status === 404) throw new Error("The offer is no longer on the company's job board");
    if (feed.status < 200 || feed.status >= 300) throw new Error(`The job board answered HTTP ${feed.status}`);
    const job = parseAtsJob(ref, JSON.parse(feed.text), url);
    if (!job) throw new Error("The offer is no longer on the company's job board");
    return job;
  }

  const page = await fetchPublicPage(url, 15_000, 1_000_000);
  if (page.status < 200 || page.status >= 300) throw new Error(`The page answered HTTP ${page.status}`);
  const structured = parseJsonLdJob(page.text, url);
  if (structured && structured.description.length >= 200) return { ...structured, url };
  const title = structured?.title ?? pageTitle(page.text);
  if (!title) throw new Error("No job offer was found on that page");
  return {
    url,
    title,
    company: structured?.company ?? null,
    location: structured?.location ?? null,
    isRemote: structured?.isRemote ?? false,
    description: extractOfferText(page.text),
    postedAt: structured?.postedAt ?? null,
    source: "web",
  };
}

/**
 * Whether the ATS still lists the job: "active" or "expired", or null when the link is not on a
 * known ATS (the caller then reads the page itself). Network trouble throws.
 */
export async function atsJobState(url: string): Promise<{ state: "active" | "expired"; detail: string } | null> {
  const ref = detectAtsJob(url);
  if (!ref) return null;
  const feed = await fetchPublicPage(feedUrl(ref), 20_000, FEED_MAX_CHARS);
  if (feed.status === 404 || feed.status === 410) return { state: "expired", detail: `Removed from the ${ref.ats} job board` };
  if (feed.status < 200 || feed.status >= 300) throw new Error(`The ${ref.ats} job board answered HTTP ${feed.status}`);
  const job = parseAtsJob(ref, JSON.parse(feed.text), url);
  return job
    ? { state: "active", detail: `Listed on the ${ref.ats} job board` }
    : { state: "expired", detail: `No longer on the ${ref.ats} job board` };
}
