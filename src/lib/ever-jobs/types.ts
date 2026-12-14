export type TailorCVJob = {
  id: string;
  title: string;
  companyName: string | null;
  locationLabel: string | null;
  isRemote: boolean;
  source: string | null;
  jobUrl: string;
  postedAt: string | null;
  salaryLabel: string | null;
  descriptionSnippet: string | null;
  /** Full offer text (markdown), needed to evaluate the offer and tailor a CV. */
  description: string | null;
  logoUrl: string | null;
  signals: JobSignals;
};

/** Ever Jobs enrichment: is the offer still live, does it look legitimate, what level is it. */
export type JobSignals = {
  liveness: "active" | "expired" | "uncertain" | null;
  legitimacy: "verified" | "likely" | "uncertain" | null;
  legitimacyReasons: string[];
  careerLevel: string | null;
};

export type JobSearchPagination = {
  count: number;
  currentPage: number;
  pageSize: number;
  totalPages: number | null;
  nextPage: number | null;
  previousPage: number | null;
};

export type TailorCVJobSearchInput = {
  searchTerm: string;
  location?: string;
  isRemote?: boolean;
  page?: number;
  pageSize?: number;
  sites?: string[];
  hoursOld?: number;
  careerLevels?: string[];
  excludeTitleTerms?: string[];
};

export type TailorCVJobSearchResult = {
  jobs: TailorCVJob[];
  pagination: JobSearchPagination;
  cached: boolean;
};
