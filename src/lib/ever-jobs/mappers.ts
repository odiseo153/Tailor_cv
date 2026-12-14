import type { EverJobsSearchResponse } from "./schemas";
import type { TailorCVJob, TailorCVJobSearchResult } from "./types";

function formatLocationLabel(
  location: EverJobsSearchResponse["jobs"][number]["location"],
): string | null {
  if (!location) {
    return null;
  }

  const parts = [location.city, location.state, location.country].filter(Boolean);

  return parts.length > 0 ? parts.join(", ") : null;
}

function formatSalaryLabel(
  compensation: EverJobsSearchResponse["jobs"][number]["compensation"],
): string | null {
  if (!compensation || !compensation.currency) {
    return null;
  }

  const intervalMap: Record<string, string> = {
    hourly: "/hr",
    daily: "/day",
    weekly: "/wk",
    monthly: "/mo",
    yearly: "/yr",
  };

  const formatter = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: compensation.currency,
    maximumFractionDigits: 0,
  });

  const min = compensation.minAmount ?? null;
  const max = compensation.maxAmount ?? null;
  const intervalSuffix = compensation.interval
    ? ` ${intervalMap[compensation.interval] ?? `/${compensation.interval}`}`
    : "";

  if (min && max) {
    return `${formatter.format(min)} - ${formatter.format(max)}${intervalSuffix}`;
  }

  if (min) {
    return `${formatter.format(min)}${intervalSuffix}`;
  }

  if (max) {
    return `${formatter.format(max)}${intervalSuffix}`;
  }

  return null;
}

function stripMarkdown(value: string) {
  return value
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[`*_>#-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function createDescriptionSnippet(description: string | null | undefined) {
  if (!description) {
    return null;
  }

  const stripped = stripMarkdown(description);

  if (!stripped) {
    return null;
  }

  if (stripped.length <= 180) {
    return stripped;
  }

  return `${stripped.slice(0, 177).trimEnd()}...`;
}

function oneOf<T extends string>(value: string | undefined, allowed: readonly T[]): T | null {
  return value && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

function mapJob(job: EverJobsSearchResponse["jobs"][number]): TailorCVJob {
  return {
    id: String(job.id),
    title: job.title?.trim() || "Untitled role",
    companyName: job.companyName?.trim() || null,
    locationLabel: formatLocationLabel(job.location),
    isRemote: Boolean(job.isRemote),
    source: job.site?.trim() || null,
    jobUrl: job.jobUrl,
    postedAt: job.datePosted || null,
    salaryLabel: formatSalaryLabel(job.compensation),
    descriptionSnippet: createDescriptionSnippet(job.description),
    description: job.description?.trim() || null,
    logoUrl: job.logoUrl || null,
    signals: {
      liveness: oneOf(job.liveness?.state, ["active", "expired", "uncertain"] as const),
      legitimacy: oneOf(job.legitimacy?.state, ["verified", "likely", "uncertain"] as const),
      legitimacyReasons: job.legitimacy?.reasons ?? [],
      careerLevel: job.careerLevel?.level && job.careerLevel.level !== "unknown" ? job.careerLevel.level : null,
    },
  };
}

export function mapEverJobsResponse(
  payload: EverJobsSearchResponse,
): TailorCVJobSearchResult {
  return {
    jobs: payload.jobs.map(mapJob),
    pagination: {
      count: payload.count,
      currentPage: payload.current_page ?? 1,
      pageSize: payload.page_size ?? payload.jobs.length,
      totalPages: payload.total_pages ?? null,
      nextPage: payload.next_page ?? null,
      previousPage: payload.previous_page ?? null,
    },
    cached: payload.cached ?? false,
  };
}

const STOPWORDS = new Set(["and", "the", "for", "with", "remote", "de", "del", "los", "las", "para", "con", "remoto", "y"]);

/**
 * Some sources ignore the search term and return their latest offers of any field.
 * Keeps only offers whose title or description contains a word of the search.
 */
export function filterRelevant<T extends { title: string; description: string | null }>(jobs: T[], searchTerm: string): T[] {
  const fold = (text: string) => text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const words = fold(searchTerm)
    .split(/[^a-z0-9+#.]+/)
    .map((word) => word.replace(/^\.+|\.+$/g, ""))
    .filter((word) => word.length >= 2 && !STOPWORDS.has(word));
  if (!words.length) return jobs;
  const patterns = words.map(
    // Prefix match ("develop" finds "developer"); short words ("go", "ui") must match whole.
    (word) =>
      new RegExp(
        `(^|[^a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${word.length <= 3 ? "(?![a-z0-9])" : ""}`,
        "i",
      ),
  );
  return jobs.filter((job) => {
    const text = fold(`${job.title}\n${job.description ?? ""}`);
    return patterns.some((pattern) => pattern.test(text));
  });
}

/**
 * LinkedIn lists one remote role once per city. Keeps the first offer of each company and
 * title (preferring one with a description) and notes how many places it was listed in.
 */
export function collapseReposts<T extends { title: string; companyName: string | null; locationLabel: string | null; description: string | null }>(jobs: T[]): T[] {
  const fold = (text: string | null) => (text ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  const groups = new Map<string, T[]>();
  for (const job of jobs) {
    const key = `${fold(job.companyName)}|${fold(job.title)}`;
    groups.set(key, [...(groups.get(key) ?? []), job]);
  }
  return [...groups.values()].map((group) => {
    const best = group.find((job) => (job.description ?? "").trim().length >= 200) ?? group[0];
    if (group.length === 1) return best;
    const countries = [...new Set(group.map((job) => job.locationLabel?.split(",").pop()?.trim()).filter(Boolean))];
    return { ...best, locationLabel: `${countries.slice(0, 4).join(", ")}${countries.length > 4 ? "…" : ""} (${group.length})` };
  });
}
