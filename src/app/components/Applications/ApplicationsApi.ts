import { requestJson } from "@/lib/client/http";
import type { PostingDetail, PostingRow, PostingStatus, Template } from "./shared";

export type GenerateItem = { id: string; wantsCoverLetter: boolean };
export type PostingUpdate = { status?: PostingStatus; notes?: string; wantsCoverLetter?: boolean };
export type SavedJob = {
  jobUrl: string;
  title: string;
  companyName?: string | null;
  locationLabel?: string | null;
  isRemote?: boolean;
  source?: string | null;
  salaryLabel?: string | null;
  postedAt?: string | null;
  description?: string | null;
  signals?: Record<string, unknown> | null;
};

const base = "/api/job-postings";

/** Every call the UI makes to the job pipeline API (saved offers, CVs, letters, interview prep). */
export class ApplicationsApi {
  static list() {
    return requestJson<{ postings: PostingRow[] }>(base).then((data) => data.postings);
  }

  static get(id: string) {
    return requestJson<{ posting: PostingDetail }>(`${base}/${id}`).then((data) => data.posting);
  }

  static save(jobs: SavedJob[], evaluate = true) {
    return requestJson<{ saved: number; queued: number; ids: string[] }>(base, { method: "POST", body: { jobs, evaluate } });
  }

  static importFromUrl(url: string) {
    return requestJson<{ title?: string; alreadySaved: boolean }>(`${base}/import`, { method: "POST", body: { url } });
  }

  static update(id: string, changes: PostingUpdate) {
    return requestJson(`${base}/${id}`, { method: "PATCH", body: changes });
  }

  static remove(id: string) {
    return requestJson(`${base}/${id}`, { method: "DELETE" });
  }

  static evaluate(ids: string[]) {
    return requestJson<{ queued: number }>(`${base}/evaluate`, { method: "POST", body: { ids } });
  }

  /** Queues the CV (and the letter where asked) for each offer; templateId null = default template. */
  static generateCv(items: GenerateItem[], templateId: string | null = null) {
    return requestJson<{ queued: number }>(`${base}/generate`, { method: "POST", body: { items, templateId } });
  }

  /** Queues only the cover letter, for an offer whose CV was generated without one. */
  static generateLetter(id: string) {
    return requestJson<{ queued: number }>(`${base}/${id}/letter`, { method: "POST" });
  }

  /** Quality loop on the latest CV: revised with its fixes, kept only if it checks better. */
  static improve(id: string) {
    return requestJson<{ queued: number }>(`${base}/${id}/improve`, { method: "POST" });
  }

  static prepareInterview(id: string) {
    return requestJson<{ queued: number }>(`${base}/${id}/interview`, { method: "POST" });
  }

  static verifyLink(id: string) {
    return requestJson(`${base}/${id}/verify`, { method: "POST" });
  }

  static saveCv(id: string, cvId: string, changes: { html?: string; coverLetterHtml?: string | null }) {
    return requestJson(`${base}/${id}/cvs/${cvId}`, { method: "PATCH", body: changes });
  }

  static templates() {
    return requestJson<{ templates: Template[] }>("/api/templates").then((data) => data.templates ?? []);
  }

  static settings() {
    return requestJson<{ aiReview: boolean }>("/api/pipeline-settings");
  }

  static saveSettings(settings: { aiReview: boolean }) {
    return requestJson("/api/pipeline-settings", { method: "PUT", body: settings });
  }
}
