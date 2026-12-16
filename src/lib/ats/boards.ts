/**
 * Job pages on applicant tracking systems (ATS) and their official, keyless JSON feeds — the same
 * ones the company's careers page reads. Ported from job-hunt-agents sources/boards.py and
 * services/discover.py. Pure functions: fetching lives in ./import.ts.
 */
import { htmlToText } from "@/lib/pipeline/checks";

export type AtsName = "greenhouse" | "lever" | "ashby" | "smartrecruiters" | "workable" | "recruitee";

/** Which ATS serves a job page, the company's board token and the job's id on that board. */
export type AtsJobRef = { ats: AtsName; token: string; jobId: string; eu?: boolean };

export type ImportedJob = {
  url: string;
  title: string;
  company: string | null;
  location: string | null;
  isRemote: boolean;
  description: string;
  postedAt: string | null;
  source: string;
};

const TOKEN = "[A-Za-z0-9._-]+";

/** Recognises a job page link on one of the supported ATS, or returns null. */
export function detectAtsJob(raw: string): AtsJobRef | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const path = url.pathname;
  let m: RegExpMatchArray | null;

  if (/(^|\.)greenhouse\.io$/.test(host)) {
    // boards.greenhouse.io/{token}/jobs/{id}, job-boards(.eu).greenhouse.io/{token}/jobs/{id}
    if ((m = path.match(new RegExp(`^/(${TOKEN})/jobs/(\\d+)`)))) return { ats: "greenhouse", token: m[1], jobId: m[2] };
    // boards.greenhouse.io/embed/job_app?for={token}&token={id}
    const forToken = url.searchParams.get("for");
    const jobToken = url.searchParams.get("token") ?? url.searchParams.get("gh_jid");
    if (forToken && jobToken && /^\d+$/.test(jobToken) && new RegExp(`^${TOKEN}$`).test(forToken)) {
      return { ats: "greenhouse", token: forToken, jobId: jobToken };
    }
    return null;
  }
  if (host === "jobs.lever.co" || host === "jobs.eu.lever.co") {
    if ((m = path.match(new RegExp(`^/(${TOKEN})/([0-9a-f-]{36})`, "i")))) {
      return { ats: "lever", token: m[1], jobId: m[2], eu: host.includes(".eu.") };
    }
    return null;
  }
  if (host === "jobs.ashbyhq.com") {
    if ((m = path.match(/^\/([^/]+)\/([0-9a-f-]{36})/i))) return { ats: "ashby", token: decodeURIComponent(m[1]), jobId: m[2] };
    return null;
  }
  if (host === "jobs.smartrecruiters.com" || host === "careers.smartrecruiters.com") {
    if ((m = path.match(new RegExp(`^/(${TOKEN})/(\\d+)`)))) return { ats: "smartrecruiters", token: m[1], jobId: m[2] };
    return null;
  }
  if (host === "apply.workable.com") {
    if ((m = path.match(new RegExp(`^/(${TOKEN})/j/([A-Za-z0-9]+)`)))) return { ats: "workable", token: m[1], jobId: m[2] };
    return null;
  }
  if ((m = host.match(/^([a-z0-9-]+)\.recruitee\.com$/))) {
    const slug = path.match(/^\/o\/([^/?#]+)/)?.[1];
    if (slug) return { ats: "recruitee", token: m[1], jobId: decodeURIComponent(slug) };
    return null;
  }
  return null;
}

/** The feed to read for a job: one posting, or the whole board when the ATS has no per-job endpoint. */
export function feedUrl(ref: AtsJobRef): string {
  const t = encodeURIComponent(ref.token);
  const id = encodeURIComponent(ref.jobId);
  switch (ref.ats) {
    case "greenhouse":
      return `https://boards-api.greenhouse.io/v1/boards/${t}/jobs/${id}`;
    case "lever":
      return `https://${ref.eu ? "api.eu.lever.co" : "api.lever.co"}/v0/postings/${t}/${id}?mode=json`;
    case "ashby":
      return `https://api.ashbyhq.com/posting-api/job-board/${t}`;
    case "smartrecruiters":
      return `https://api.smartrecruiters.com/v1/companies/${t}/postings/${id}`;
    case "workable":
      return `https://apply.workable.com/api/v1/widget/accounts/${t}?details=true`;
    case "recruitee":
      return `https://${t}.recruitee.com/api/offers/`;
  }
}

const decodeEntities = (value: string) =>
  value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");

const str = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const day = (value: unknown) => {
  if (typeof value === "number") return new Date(value).toISOString().slice(0, 10);
  const s = str(value);
  return s && !Number.isNaN(Date.parse(s)) ? new Date(s).toISOString().slice(0, 10) : null;
};
const place = (...parts: unknown[]) => parts.map(str).filter(Boolean).join(", ") || null;
const prettyToken = (token: string) => token.replace(/[-_.]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
type Obj = Record<string, unknown>;
const obj = (value: unknown): Obj => (value && typeof value === "object" ? (value as Obj) : {});

/**
 * The job from the ATS feed, or null when the feed no longer lists it (the job was closed).
 * `payload` is the parsed JSON of feedUrl(ref).
 */
export function parseAtsJob(ref: AtsJobRef, payload: unknown, pageUrl: string): ImportedJob | null {
  const source = ref.ats;
  const data = obj(payload);
  switch (ref.ats) {
    case "greenhouse": {
      if (!str(data.title)) return null;
      return {
        url: str(data.absolute_url) ?? pageUrl,
        title: str(data.title)!,
        company: str(data.company_name) ?? prettyToken(ref.token),
        location: str(obj(data.location).name),
        isRemote: /remote/i.test(String(obj(data.location).name ?? "")),
        // Greenhouse sends the description HTML entity-escaped.
        description: htmlToText(decodeEntities(String(data.content ?? ""))),
        postedAt: day(data.first_published ?? data.updated_at),
        source,
      };
    }
    case "lever": {
      if (!str(data.text)) return null;
      const categories = obj(data.categories);
      const lists = Array.isArray(data.lists)
        ? data.lists.map((list) => `${str(obj(list).text) ?? ""}\n${htmlToText(String(obj(list).content ?? ""))}`)
        : [];
      return {
        url: str(data.hostedUrl) ?? pageUrl,
        title: str(data.text)!,
        company: prettyToken(ref.token),
        location: str(categories.location),
        isRemote: data.workplaceType === "remote",
        description: [str(data.descriptionPlain) ?? htmlToText(String(data.description ?? "")), ...lists, str(data.additionalPlain) ?? ""]
          .filter(Boolean)
          .join("\n\n"),
        postedAt: day(data.createdAt),
        source,
      };
    }
    case "ashby": {
      const job = (Array.isArray(data.jobs) ? data.jobs : []).map(obj).find((j) => j.id === ref.jobId);
      if (!job) return null;
      return {
        url: str(job.jobUrl) ?? pageUrl,
        title: str(job.title) ?? "",
        company: prettyToken(ref.token),
        location: str(job.location),
        isRemote: job.isRemote === true,
        description: str(job.descriptionPlain) ?? htmlToText(String(job.descriptionHtml ?? "")),
        postedAt: day(job.publishedAt),
        source,
      };
    }
    case "smartrecruiters": {
      if (!str(data.name) || data.active === false) return null;
      const location = obj(data.location);
      const sections = obj(obj(data.jobAd).sections);
      const description = ["companyDescription", "jobDescription", "qualifications", "additionalInformation"]
        .map((key) => obj(sections[key]))
        .filter((section) => str(section.text))
        .map((section) => `${str(section.title) ?? ""}\n${htmlToText(String(section.text))}`.trim())
        .join("\n\n");
      return {
        url: str(data.postingUrl) ?? pageUrl,
        title: str(data.name)!,
        company: str(obj(data.company).name) ?? prettyToken(ref.token),
        location: str(location.fullLocation) ?? place(location.city, location.country),
        isRemote: location.remote === true,
        description,
        postedAt: day(data.releasedDate),
        source,
      };
    }
    case "workable": {
      const job = (Array.isArray(data.jobs) ? data.jobs : []).map(obj).find((j) => j.shortcode === ref.jobId);
      if (!job) return null;
      const locations = Array.isArray(job.locations) && job.locations.length ? job.locations.map(obj) : [{ city: job.city, country: job.country }];
      return {
        url: str(job.url) ?? pageUrl,
        title: str(job.title) ?? "",
        company: str(data.name) ?? prettyToken(ref.token),
        location: locations.map((loc) => place(loc.city, loc.country)).filter(Boolean).join("; ") || null,
        isRemote: job.telecommuting === true,
        description: htmlToText(String(job.description ?? "")),
        postedAt: day(job.published_on ?? job.created_at),
        source,
      };
    }
    case "recruitee": {
      const job = (Array.isArray(data.offers) ? data.offers : []).map(obj).find((j) => j.slug === ref.jobId);
      if (!job) return null;
      return {
        url: str(job.careers_url) ?? pageUrl,
        title: str(job.title) ?? "",
        company: str(job.company_name) ?? prettyToken(ref.token),
        location: str(job.location) ?? place(job.city, job.country),
        isRemote: job.remote === true,
        description: htmlToText(`${job.description ?? ""}\n${job.requirements ?? ""}`),
        postedAt: day(job.published_at ?? job.created_at),
        source,
      };
    }
  }
}

/**
 * The job from a page's schema.org JobPosting data (JSON-LD), which most careers sites embed
 * for search engines. Null when the page has none.
 */
export function parseJsonLdJob(html: string, pageUrl: string): ImportedJob | null {
  const blocks = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) ?? [];
  for (const block of blocks) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(block.replace(/^<script[^>]*>|<\/script>$/gi, "").trim());
    } catch {
      continue;
    }
    const nodes: unknown[] = Array.isArray(parsed) ? parsed : [parsed, ...(Array.isArray(obj(parsed)["@graph"]) ? (obj(parsed)["@graph"] as unknown[]) : [])];
    const job = nodes.map(obj).find((node) => [node["@type"]].flat().includes("JobPosting"));
    if (!job || !str(job.title)) continue;
    const locations = [job.jobLocation].flat().map((loc) => obj(obj(loc).address));
    return {
      url: str(job.url) ?? pageUrl,
      title: htmlToText(String(job.title)),
      company: str(obj(job.hiringOrganization).name),
      location: locations.map((a) => place(a.addressLocality, a.addressRegion, a.addressCountry)).filter(Boolean).join("; ") || null,
      isRemote: job.jobLocationType === "TELECOMMUTE",
      description: htmlToText(decodeEntities(String(job.description ?? ""))),
      postedAt: day(job.datePosted),
      source: "web",
    };
  }
  return null;
}

/** The page's title for offers without structured data (og:title, else <title>). */
export function pageTitle(html: string): string | null {
  const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1];
  const title = og ?? html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  return title ? htmlToText(decodeEntities(title)).slice(0, 300) || null : null;
}
