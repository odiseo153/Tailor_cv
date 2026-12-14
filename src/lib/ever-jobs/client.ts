import "server-only";

import { EverJobsSearchResponseSchema, type JobSearchRequestInput } from "./schemas";
import { assertEverJobsConfig, everJobsConfig } from "./config";
import { collapseReposts, filterRelevant, mapEverJobsResponse } from "./mappers";
import type { TailorCVJob, TailorCVJobSearchResult } from "./types";

export class EverJobsClientError extends Error {
  status: number;

  constructor(message: string, status = 500) {
    super(message);
    this.name = "EverJobsClientError";
    this.status = status;
  }
}

function sanitizeSites(sites: string[] | undefined) {
  const normalized = Array.from(
    new Set(
      (sites ?? []).map((site) => site.trim().toLowerCase()).filter(Boolean),
    ),
  ).filter((site) => everJobsConfig.allowedSites.includes(site));

  if (normalized.length > 0) {
    return normalized;
  }

  if (everJobsConfig.defaultSites.length > 0) {
    return everJobsConfig.defaultSites;
  }

  return everJobsConfig.allowedSites;
}

/** Results of one search, kept so moving between pages does not run the search again. */
const searchCache = new Map<string, { expires: number; jobs: TailorCVJob[] }>();
const CACHE_MS = 10 * 60 * 1000;
/** Ever Jobs returns at most this many offers per request; TailorCV paginates them. */
const UPSTREAM_PAGE_SIZE = 100;

/** Offers with a description first (they can be evaluated as they are), keeping the source order. */
export function descriptionFirst(jobs: TailorCVJob[]): TailorCVJob[] {
  const hasText = (job: TailorCVJob) => (job.description ?? "").trim().length >= 200;
  return [...jobs.filter(hasText), ...jobs.filter((job) => !hasText(job))];
}

async function fetchAllJobs(input: JobSearchRequestInput, siteType: string[]): Promise<TailorCVJob[]> {
  const config = assertEverJobsConfig();
  const locations = input.location ? [input.location] : config.defaultLocations;
  const key = JSON.stringify([
    input.searchTerm.toLowerCase(), locations, input.isRemote, siteType,
    input.hoursOld, input.careerLevels, input.excludeTitleTerms,
  ]);
  const cached = searchCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.jobs;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), config.timeoutMs);
  const searchParams = new URLSearchParams({
    format: "json",
    paginate: "true",
    page: "1",
    page_size: String(UPSTREAM_PAGE_SIZE),
    // Drop duplicates across sources and rate each offer's legitimacy. (Liveness probes every
    // link and made searches take minutes; each saved offer has its own link check instead.)
    dedup: "true",
    legitimacy: "true",
  });

  try {
    const response = await fetch(
      `${config.apiUrl.replace(/\/$/, "")}/api/jobs/search?${searchParams.toString()}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(config.apiKey ? { "x-api-key": config.apiKey } : {}),
        },
        body: JSON.stringify({
          searchTerm: input.searchTerm,
          ...(locations.length ? { locations } : {}),
          isRemote: input.isRemote ?? false,
          resultsWanted: 25,
          country: config.defaultCountry,
          descriptionFormat: "markdown",
          siteType,
          ...(input.hoursOld ? { hoursOld: input.hoursOld } : {}),
          ...(input.careerLevels?.length ? { careerLevels: input.careerLevels } : {}),
          ...(input.excludeTitleTerms?.length ? { excludeTitleTerms: input.excludeTitleTerms } : {}),
        }),
        cache: "no-store",
        signal: controller.signal,
      },
    );

    if (!response.ok) {
      throw new EverJobsClientError("Ever Jobs request failed", response.status);
    }

    const parsed = EverJobsSearchResponseSchema.safeParse(await response.json());
    if (!parsed.success) {
      throw new EverJobsClientError("Ever Jobs response validation failed", 502);
    }

    const jobs = descriptionFirst(collapseReposts(filterRelevant(mapEverJobsResponse(parsed.data).jobs, input.searchTerm)));
    searchCache.set(key, { expires: Date.now() + CACHE_MS, jobs });
    for (const [entryKey, entry] of searchCache) if (entry.expires <= Date.now()) searchCache.delete(entryKey);
    return jobs;
  } catch (error) {
    if (error instanceof EverJobsClientError) {
      throw error;
    }

    if (error instanceof Error && error.name === "AbortError") {
      throw new EverJobsClientError("Ever Jobs request timed out", 504);
    }

    throw new EverJobsClientError("Ever Jobs network failure", 502);
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function searchJobs(
  input: JobSearchRequestInput,
): Promise<TailorCVJobSearchResult> {
  const config = assertEverJobsConfig();
  const pageSize = input.pageSize ?? config.defaultPageSize;
  const jobs = await fetchAllJobs(input, sanitizeSites(input.sites));
  const totalPages = Math.max(1, Math.ceil(jobs.length / pageSize));
  const page = Math.min(input.page ?? 1, totalPages);

  return {
    jobs: jobs.slice((page - 1) * pageSize, page * pageSize),
    pagination: {
      count: jobs.length,
      currentPage: page,
      pageSize,
      totalPages,
      nextPage: page < totalPages ? page + 1 : null,
      previousPage: page > 1 ? page - 1 : null,
    },
    cached: false,
  };
}

export async function pingEverJobsServer(): Promise<void> {
  const config = assertEverJobsConfig();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), Math.min(config.timeoutMs, 10000));

  try {
    const response = await fetch(
      `${config.apiUrl.replace(/\/$/, "")}/ping`,
      {
        method: "GET",
        cache: "no-store",
        signal: controller.signal,
      },
    );

    if (!response.ok) {
      throw new EverJobsClientError("Ever Jobs ping failed", response.status);
    }
  } catch (error) {
    if (error instanceof EverJobsClientError) {
      throw error;
    }

    if (error instanceof Error && error.name === "AbortError") {
      throw new EverJobsClientError("Ever Jobs ping timed out", 504);
    }

    throw new EverJobsClientError("Ever Jobs ping network failure", 502);
  } finally {
    clearTimeout(timeoutId);
  }
}
