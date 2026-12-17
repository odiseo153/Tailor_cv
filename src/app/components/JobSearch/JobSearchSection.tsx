"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { ListChecks, Loader2, LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";

import { useI18n } from "@/app/context/I18nContext";
import { ApplicationsApi } from "@/app/components/Applications/ApplicationsApi";
import { errorMessage as messageOf } from "@/lib/client/http";
import type {
  JobSearchPagination,
  TailorCVJob,
  TailorCVJobSearchResult,
} from "@/lib/ever-jobs/types";
import JobResultsList from "./JobResultsList";
import JobSearchEmptyState from "./JobSearchEmptyState";
import JobSearchErrorState from "./JobSearchErrorState";
import JobSearchForm from "./JobSearchForm";
import JobSearchSkeleton from "./JobSearchSkeleton";

type SearchState = "idle" | "loading" | "success" | "empty" | "error";
type AvailabilityState = "checking" | "available" | "unavailable";

type JobSearchFormValues = {
  searchTerm: string;
  location: string;
  isRemote: boolean;
  pageSize: number;
  sites: string[];
  hoursOld: number;
  careerLevels: string[];
  excludeTitleTerms: string;
};

const initialPagination: JobSearchPagination = {
  count: 0,
  currentPage: 1,
  pageSize: 10,
  totalPages: null,
  nextPage: null,
  previousPage: null,
};

type JobSearchSectionProps = {
  initialPageSize: number;
  initialSites: string[];
  allowedSites: string[];
};

async function parseResponse(response: Response, t: (key: string) => string) {
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    // Show the real server error first, with the i18n label as context
    const serverMsg = payload?.error as string | undefined;
    const label = t("job_search.states.error");
    const message = serverMsg ? `${label}: ${serverMsg}` : label;

    throw new Error(message);
  }

  return payload as TailorCVJobSearchResult;
}

export default function JobSearchSection({
  initialPageSize,
  initialSites,
  allowedSites,
}: JobSearchSectionProps) {
  const { t } = useI18n();
  const { status: sessionStatus } = useSession();
  const [formValues, setFormValues] = useState<JobSearchFormValues>({
    searchTerm: "",
    location: "",
    isRemote: false,
    pageSize: initialPageSize,
    sites: initialSites,
    hoursOld: 0,
    careerLevels: [],
    excludeTitleTerms: "",
  });
  const [selectedJobs, setSelectedJobs] = useState<Map<string, TailorCVJob>>(new Map());
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [status, setStatus] = useState<SearchState>("idle");
  const [jobs, setJobs] = useState<TailorCVJob[]>([]);
  const [pagination, setPagination] = useState<JobSearchPagination>(initialPagination);
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [availabilityState, setAvailabilityState] = useState<AvailabilityState>("checking");
  const [availabilityMessage, setAvailabilityMessage] = useState<string | null>(null);

  const isSubmitting = status === "loading";
  const isSearchDisabled = availabilityState !== "available";

  /** A new search starts over; moving between pages keeps the selection. */
  const performSearch = async (page: number, newSearch = true) => {
    if (availabilityState !== "available") {
      setStatus("error");
      setErrorMessage(
        availabilityMessage || t("job_search.states.server_unavailable"),
      );
      return;
    }

    const payload = {
      searchTerm: formValues.searchTerm.trim(),
      location: formValues.location.trim(),
      isRemote: formValues.isRemote,
      page,
      pageSize: formValues.pageSize,
      sites: formValues.sites,
      ...(formValues.hoursOld ? { hoursOld: formValues.hoursOld } : {}),
      ...(formValues.careerLevels.length ? { careerLevels: formValues.careerLevels } : {}),
      ...(formValues.excludeTitleTerms.trim()
        ? {
            excludeTitleTerms: formValues.excludeTitleTerms
              .split(",")
              .map((term) => term.trim())
              .filter(Boolean)
              .slice(0, 20),
          }
        : {}),
    };

    if (payload.searchTerm.length < 2) {
      setValidationMessage(t("job_search.validation.search_term"));
      setStatus("idle");
      return;
    }

    if (payload.sites.length === 0) {
      setValidationMessage(t("job_search.validation.sites"));
      setStatus("idle");
      return;
    }

    setValidationMessage(null);
    setErrorMessage(null);

    if (!newSearch) {
      setIsLoadingMore(true);
    } else {
      setStatus("loading");
      setJobs([]);
      setSelectedJobs(new Map());
      setSaveMessage(null);
      setPagination({
        ...initialPagination,
        pageSize: formValues.pageSize,
      });
    }

    try {
      const response = await fetch("/api/job-search", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      const result = await parseResponse(response, t);

      setJobs(result.jobs);
      setPagination(result.pagination);
      setStatus(result.jobs.length > 0 ? "success" : "empty");
      if (!newSearch) window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : t("job_search.states.error");

      if (!newSearch) {
        setErrorMessage(message);
      } else {
        setStatus("error");
        setErrorMessage(message);
      }
    } finally {
      setIsLoadingMore(false);
    }
  };

  const toggleSelected = (job: TailorCVJob) => {
    setSelectedJobs((current) => {
      const next = new Map(current);
      if (next.has(job.jobUrl)) next.delete(job.jobUrl);
      else next.set(job.jobUrl, job);
      return next;
    });
  };

  const saveSelected = async () => {
    const chosen = [...selectedJobs.values()];
    if (!chosen.length) return;
    setIsSaving(true);
    setSaveMessage(null);
    try {
      const payload = await ApplicationsApi.save(
        chosen.map((job) => ({
          jobUrl: job.jobUrl,
          title: job.title,
          companyName: job.companyName,
          locationLabel: job.locationLabel,
          isRemote: job.isRemote,
          source: job.source,
          salaryLabel: job.salaryLabel,
          postedAt: job.postedAt,
          description: job.description,
          signals: { ...job.signals, logoUrl: job.logoUrl },
        })),
      ).catch((saveError) => {
        throw new Error(`${t("job_search.select.save_error")}: ${messageOf(saveError)}`);
      });
      setSaveMessage(
        t("job_search.select.saved")
          .replace("{saved}", String(payload.saved))
          .replace("{queued}", String(payload.queued)),
      );
      setSelectedJobs(new Map());
    } catch (error) {
      setSaveMessage(messageOf(error));
    } finally {
      setIsSaving(false);
    }
  };

  const onSearch = () => {
    void performSearch(1, true);
  };

  const onPageChange = (page: number) => {
    if (isLoadingMore || page === pagination.currentPage) return;
    void performSearch(page, false);
  };

  useEffect(() => {
    let cancelled = false;

    const checkAvailability = async () => {
      try {
        const response = await fetch("/api/job-search", {
          method: "GET",
          cache: "no-store",
        });
        const payload = await response.json().catch(() => null);

        if (!response.ok || payload?.available !== true) {
          const serverMsg = payload?.error as string | undefined;
          const label = t("job_search.states.server_unavailable");
          throw new Error(serverMsg ? `${label}: ${serverMsg}` : label);
        }

        console.log(payload);
        if (!cancelled) {
          setAvailabilityState("available");
          setAvailabilityMessage(null);
        }
      } catch (error) {
        if (!cancelled) {
          setAvailabilityState("unavailable");
          setAvailabilityMessage(
            error instanceof Error
              ? error.message
              : t("job_search.states.server_unavailable"),
          );
        }
      }
    };

    void checkAvailability();

    return () => {
      cancelled = true;
    };
  }, [t]);

  return (
    <div className="space-y-8">
      <section className="grid gap-8 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
        <div className="lg:sticky lg:top-24">
          <JobSearchForm
            values={formValues}
            availableSites={allowedSites}
            onChange={setFormValues}
            onSubmit={onSearch}
            isSubmitting={isSubmitting}
            isDisabled={isSearchDisabled}
            validationMessage={validationMessage}
            t={t}
          />
        </div>

        <div className="space-y-6">
          {availabilityState === "checking" ? <JobSearchSkeleton /> : null}

          {availabilityState === "unavailable" ? (
            <JobSearchErrorState
              title={t("job_search.states.server_unavailable_title")}
              description={
                availabilityMessage || t("job_search.states.server_unavailable")
              }
            />
          ) : null}

          {availabilityState === "available" && status === "idle" ? (
            <JobSearchEmptyState
              title={t("job_search.states.idle_title")}
              description={t("job_search.states.idle_description")}
            />
          ) : null}

          {availabilityState === "available" && status === "loading" ? (
            <JobSearchSkeleton />
          ) : null}

          {availabilityState === "available" && status === "error" ? (
            <JobSearchErrorState
              title={t("job_search.states.error_title")}
              description={errorMessage || t("job_search.states.error")}
            />
          ) : null}

          {availabilityState === "available" && status === "empty" ? (
            <JobSearchEmptyState
              title={t("job_search.states.empty_title")}
              description={t("job_search.states.empty")}
            />
          ) : null}

          {availabilityState === "available" && status === "success" ? (
            <>
              {errorMessage ? (
                <JobSearchErrorState
                  title={t("job_search.states.load_more_error_title")}
                  description={errorMessage}
                />
              ) : null}
              <div className="sticky top-20 z-10 flex flex-col gap-3 rounded-2xl border border-primary/20 bg-white/95 px-5 py-4 shadow-sm backdrop-blur sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span className="font-medium text-slate-900">
                    {t("job_search.select.selected_count").replace("{count}", String(selectedJobs.size))}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setSelectedJobs((current) => {
                        const next = new Map(current);
                        for (const job of jobs) next.set(job.jobUrl, job);
                        return next;
                      })
                    }
                  >
                    {t("job_search.select.select_all")}
                  </Button>
                  {selectedJobs.size ? (
                    <Button type="button" variant="ghost" size="sm" onClick={() => setSelectedJobs(new Map())}>
                      {t("job_search.select.clear")}
                    </Button>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {saveMessage ? (
                    <span className="text-sm text-slate-600">
                      {saveMessage}{" "}
                      <Link href="/postulaciones" className="font-medium text-primary underline">
                        {t("job_search.select.go_to_applications")}
                      </Link>
                    </span>
                  ) : null}
                  {sessionStatus === "unauthenticated" ? (
                    <Button asChild>
                      <Link href="/auth/login?callbackUrl=/buscar-trabajo">
                        <LogIn className="h-4 w-4" />
                        {t("job_search.select.login_to_save")}
                      </Link>
                    </Button>
                  ) : (
                    <Button type="button" onClick={saveSelected} disabled={!selectedJobs.size || isSaving}>
                      {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ListChecks className="h-4 w-4" />}
                      {isSaving ? t("job_search.select.saving") : t("job_search.select.save_evaluate")}
                    </Button>
                  )}
                </div>
              </div>
              <JobResultsList
                jobs={jobs}
                pagination={pagination}
                isLoadingPage={isLoadingMore}
                onPageChange={onPageChange}
                selectedUrls={new Set(selectedJobs.keys())}
                onToggleSelected={toggleSelected}
                t={t}
              />
            </>
          ) : null}
        </div>
      </section>
    </div>
  );
}
