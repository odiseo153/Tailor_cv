"use client";

import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { JobSearchPagination, TailorCVJob } from "@/lib/ever-jobs/types";
import JobResultCard from "./JobResultCard";

type JobResultsListProps = {
  jobs: TailorCVJob[];
  pagination: JobSearchPagination;
  isLoadingPage: boolean;
  onPageChange: (page: number) => void;
  selectedUrls: Set<string>;
  onToggleSelected: (job: TailorCVJob) => void;
  t: (key: string) => string;
};

/** Page numbers to show: first, last, and two around the current one, with gaps as null. */
function pageItems(current: number, total: number): (number | null)[] {
  const pages = new Set([1, total, current - 1, current, current + 1].filter((page) => page >= 1 && page <= total));
  const sorted = [...pages].sort((a, b) => a - b);
  const items: (number | null)[] = [];
  sorted.forEach((page, index) => {
    if (index > 0 && page - sorted[index - 1] > 1) items.push(null);
    items.push(page);
  });
  return items;
}

export default function JobResultsList({
  jobs,
  pagination,
  isLoadingPage,
  onPageChange,
  selectedUrls,
  onToggleSelected,
  t,
}: JobResultsListProps) {
  const totalPages = pagination.totalPages ?? 1;

  return (
    <div className="space-y-6">
      <div className={`space-y-4 transition-opacity ${isLoadingPage ? "opacity-50" : ""}`}>
        {jobs.map((job) => (
          <JobResultCard
            key={`${job.id}-${job.jobUrl}`}
            job={job}
            selected={selectedUrls.has(job.jobUrl)}
            onToggleSelected={() => onToggleSelected(job)}
          />
        ))}
      </div>

      {totalPages > 1 ? (
        <nav className="flex items-center justify-center gap-1" aria-label={t("job_search.pagination.label")}>
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={!pagination.previousPage || isLoadingPage}
            onClick={() => pagination.previousPage && onPageChange(pagination.previousPage)}
            aria-label={t("job_search.pagination.previous")}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          {pageItems(pagination.currentPage, totalPages).map((page, index) =>
            page === null ? (
              <span key={`gap-${index}`} className="px-2 text-slate-400">
                …
              </span>
            ) : (
              <Button
                key={page}
                type="button"
                variant={page === pagination.currentPage ? "default" : "outline"}
                size="icon"
                disabled={isLoadingPage}
                aria-current={page === pagination.currentPage ? "page" : undefined}
                onClick={() => onPageChange(page)}
              >
                {page}
              </Button>
            ),
          )}
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={!pagination.nextPage || isLoadingPage}
            onClick={() => pagination.nextPage && onPageChange(pagination.nextPage)}
            aria-label={t("job_search.pagination.next")}
          >
            {isLoadingPage ? <Loader2 className="h-4 w-4 animate-spin" /> : <ChevronRight className="h-4 w-4" />}
          </Button>
        </nav>
      ) : null}
    </div>
  );
}
