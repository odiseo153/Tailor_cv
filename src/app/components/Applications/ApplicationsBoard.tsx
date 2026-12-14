"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, FileText, Loader2, RefreshCw, Search, Sparkles, Trash2, Wand2 } from "lucide-react";

import { useI18n } from "@/app/context/I18nContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  FitBadge,
  jsonOrThrow,
  POSTING_STATUSES,
  TaskBadge,
  type Checks,
  type FitData,
  type PostingStatus,
  type Signals,
  type TaskInfo,
} from "./shared";

type PostingRow = {
  id: string;
  url: string;
  title: string;
  company: string | null;
  location: string | null;
  isRemote: boolean;
  source: string | null;
  salary: string | null;
  signals: Signals | null;
  status: PostingStatus;
  fitScore: number | null;
  fitData: FitData | null;
  wantsCoverLetter: boolean;
  appliedAt: string | null;
  createdAt: string;
  latestCv: { id: string; createdAt: string; checks: Checks | null; hasLetter: boolean } | null;
  tasks: TaskInfo[];
};

type Template = { id: string; name: string; isDefault: boolean };

const POLL_MS = 4000;

export default function ApplicationsBoard() {
  const { t } = useI18n();
  const [postings, setPostings] = useState<PostingRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [statusFilter, setStatusFilter] = useState<"all" | PostingStatus>("all");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [templateId, setTemplateId] = useState<string>("default");
  const [aiReview, setAiReview] = useState(false);
  const [busy, setBusy] = useState<"generate" | "evaluate" | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await jsonOrThrow<{ postings: PostingRow[] }>(await fetch("/api/job-postings", { cache: "no-store" }));
      setPostings(data.postings);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    }
  }, []);

  useEffect(() => {
    void load();
    fetch("/api/templates")
      .then((response) => jsonOrThrow<{ templates: Template[] }>(response))
      .then((data) => setTemplates(data.templates ?? []))
      .catch(() => setTemplates([]));
    fetch("/api/pipeline-settings")
      .then((response) => jsonOrThrow<{ aiReview: boolean }>(response))
      .then((data) => setAiReview(data.aiReview))
      .catch(() => undefined);
  }, [load]);

  const hasOpenTasks = useMemo(
    () => postings?.some((posting) => posting.tasks.some((task) => task.state === "queued" || task.state === "running")),
    [postings],
  );

  // Refresh while the worker has something to do.
  useEffect(() => {
    if (!hasOpenTasks) return;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [hasOpenTasks, load]);

  const visible = useMemo(
    () => (postings ?? []).filter((posting) => statusFilter === "all" || posting.status === statusFilter),
    [postings, statusFilter],
  );

  const patchPosting = async (id: string, body: Record<string, unknown>) => {
    setPostings((current) => current?.map((posting) => (posting.id === id ? { ...posting, ...body } : posting)) ?? null);
    try {
      await jsonOrThrow(
        await fetch(`/api/job-postings/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
    } catch (patchError) {
      setError(patchError instanceof Error ? patchError.message : String(patchError));
      void load();
    }
  };

  const toggleSelected = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const generate = async () => {
    const items = (postings ?? [])
      .filter((posting) => selected.has(posting.id))
      .map((posting) => ({ id: posting.id, wantsCoverLetter: posting.wantsCoverLetter }));
    if (!items.length) return;
    setBusy("generate");
    setNotice(null);
    try {
      const data = await jsonOrThrow<{ queued: number }>(
        await fetch("/api/job-postings/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items, templateId: templateId === "default" ? null : templateId }),
        }),
      );
      setNotice(t("applications.generate_queued").replace("{queued}", String(data.queued)));
      setSelected(new Set());
      await load();
    } catch (generateError) {
      setError(generateError instanceof Error ? generateError.message : String(generateError));
    } finally {
      setBusy(null);
    }
  };

  const evaluateAgain = async () => {
    if (!selected.size) return;
    setBusy("evaluate");
    try {
      await jsonOrThrow(
        await fetch("/api/job-postings/evaluate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: [...selected] }),
        }),
      );
      await load();
    } catch (evaluateError) {
      setError(evaluateError instanceof Error ? evaluateError.message : String(evaluateError));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm(t("applications.delete_confirm"))) return;
    try {
      await jsonOrThrow(await fetch(`/api/job-postings/${id}`, { method: "DELETE" }));
      setSelected((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
      await load();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : String(deleteError));
    }
  };

  const toggleAiReview = async (value: boolean) => {
    setAiReview(value);
    try {
      await jsonOrThrow(
        await fetch("/api/pipeline-settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ aiReview: value }),
        }),
      );
    } catch (settingsError) {
      setAiReview(!value);
      setError(settingsError instanceof Error ? settingsError.message : String(settingsError));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">{t("applications.title")}</h1>
          <p className="max-w-2xl text-slate-600">{t("applications.subtitle")}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" />
            {t("applications.refresh")}
          </Button>
          <Button asChild>
            <Link href="/buscar-trabajo">
              <Search className="h-4 w-4" />
              {t("applications.search_jobs")}
            </Link>
          </Button>
        </div>
      </div>

      <Card className="border-slate-200">
        <CardContent className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as typeof statusFilter)}>
              <SelectTrigger className="w-44" aria-label={t("applications.columns.status")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("applications.filter_all")}</SelectItem>
                {POSTING_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>
                    {t(`applications.status.${status}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={templateId} onValueChange={setTemplateId}>
              <SelectTrigger className="w-56" aria-label={t("applications.template")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">{t("applications.template_default")}</SelectItem>
                {templates.map((template) => (
                  <SelectItem key={template.id} value={template.id}>
                    {template.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={generate} disabled={!selected.size || busy !== null}>
              {busy === "generate" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
              {busy === "generate"
                ? t("applications.generating")
                : t("applications.generate").replace("{count}", String(selected.size))}
            </Button>
            <Button variant="outline" onClick={evaluateAgain} disabled={!selected.size || busy !== null}>
              <Sparkles className="h-4 w-4" />
              {t("applications.evaluate_again")}
            </Button>
          </div>
          <div className="flex items-center gap-3" title={t("applications.ai_review_hint")}>
            <Switch id="ai-review" checked={aiReview} onCheckedChange={toggleAiReview} />
            <Label htmlFor="ai-review" className="text-sm text-slate-700">
              {t("applications.ai_review")}
            </Label>
          </div>
        </CardContent>
      </Card>

      {notice ? <p className="rounded-lg bg-sky-50 px-4 py-2 text-sm text-sky-800">{notice}</p> : null}
      {error ? <p className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p> : null}

      {postings === null ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
        </div>
      ) : postings.length === 0 ? (
        <Card className="border-dashed border-slate-300">
          <CardContent className="space-y-3 py-14 text-center">
            <p className="text-lg font-medium text-slate-900">{t("applications.empty_title")}</p>
            <p className="text-slate-600">{t("applications.empty_description")}</p>
            <Button asChild>
              <Link href="/buscar-trabajo">{t("applications.search_jobs")}</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="w-10 px-4 py-3">
                  <Checkbox
                    aria-label={t("job_search.select.select_all")}
                    checked={visible.length > 0 && visible.every((posting) => selected.has(posting.id))}
                    onCheckedChange={(checked) =>
                      setSelected(checked ? new Set(visible.map((posting) => posting.id)) : new Set())
                    }
                  />
                </th>
                <th className="px-4 py-3">{t("applications.columns.offer")}</th>
                <th className="px-4 py-3">{t("applications.columns.fit")}</th>
                <th className="px-4 py-3">{t("applications.columns.letter")}</th>
                <th className="px-4 py-3">{t("applications.columns.cv")}</th>
                <th className="px-4 py-3">{t("applications.columns.status")}</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((posting) => {
                const evaluating = posting.tasks.some(
                  (task) => task.kind === "evaluate" && (task.state === "queued" || task.state === "running"),
                );
                const checks = posting.latestCv?.checks;
                return (
                  <tr key={posting.id} className={selected.has(posting.id) ? "bg-primary/5" : undefined}>
                    <td className="px-4 py-3 align-top">
                      <Checkbox
                        checked={selected.has(posting.id)}
                        onCheckedChange={() => toggleSelected(posting.id)}
                        aria-label={`${t("job_search.select.select")}: ${posting.title}`}
                      />
                    </td>
                    <td className="max-w-md px-4 py-3 align-top">
                      <Link href={`/postulaciones/${posting.id}`} className="font-medium text-slate-900 hover:text-primary hover:underline">
                        {posting.title}
                      </Link>
                      <p className="text-slate-600">
                        {[posting.company, posting.location, posting.isRemote ? "Remote" : null].filter(Boolean).join(" · ")}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {posting.source ? <Badge variant="outline">{posting.source}</Badge> : null}
                        {posting.signals?.linkCheck?.state === "expired" || posting.signals?.liveness === "expired" ? (
                          <Badge variant="outline" className="border-red-200 bg-red-50 text-red-700">
                            {t("job_search.signals.expired")}
                          </Badge>
                        ) : null}
                        {posting.tasks.map((task) => (
                          <TaskBadge key={task.id} task={task} t={t} />
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      {evaluating ? (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          {t("applications.fit_pending")}
                        </span>
                      ) : posting.fitScore == null ? (
                        <span className="text-slate-400">{t("applications.fit_none")}</span>
                      ) : (
                        <div className="space-y-1">
                          <FitBadge score={posting.fitScore} />
                          {posting.fitData?.gaps?.[0] ? (
                            <p className="max-w-[14rem] text-xs text-slate-500">{posting.fitData.gaps[0]}</p>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="flex flex-col items-start gap-1">
                        <Switch
                          checked={posting.wantsCoverLetter}
                          onCheckedChange={(value) => void patchPosting(posting.id, { wantsCoverLetter: value })}
                          aria-label={`${t("applications.columns.letter")}: ${posting.title}`}
                        />
                        {posting.fitData?.coverLetterRecommended ? (
                          <span className="text-xs text-sky-700" title={posting.fitData.coverLetterReason}>
                            {t("applications.letter_suggested")}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      {posting.latestCv ? (
                        <Link href={`/postulaciones/${posting.id}`} className="space-y-1 text-slate-700 hover:text-primary">
                          <span className="inline-flex items-center gap-1 font-medium">
                            <FileText className="h-4 w-4" />
                            {posting.latestCv.hasLetter ? `${t("applications.detail.cv")} + ${t("applications.detail.letter")}` : t("applications.detail.cv")}
                          </span>
                          {checks ? (
                            <span className="block text-xs text-slate-500">
                              ATS {checks.keywords.score}%{checks.clean ? "" : " · ⚠"}
                              {checks.review ? ` · ${checks.review.total}/100` : ""}
                            </span>
                          ) : null}
                        </Link>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <Select
                        value={posting.status}
                        onValueChange={(value) => void patchPosting(posting.id, { status: value })}
                      >
                        <SelectTrigger className="h-8 w-36" aria-label={`${t("applications.columns.status")}: ${posting.title}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {POSTING_STATUSES.map((status) => (
                            <SelectItem key={status} value={status}>
                              {t(`applications.status.${status}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="flex gap-1">
                        <Button asChild variant="ghost" size="icon" title={t("applications.open_offer")}>
                          <a href={posting.url} target="_blank" rel="noreferrer noopener">
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        </Button>
                        <Button variant="ghost" size="icon" title={t("applications.delete")} onClick={() => void remove(posting.id)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
