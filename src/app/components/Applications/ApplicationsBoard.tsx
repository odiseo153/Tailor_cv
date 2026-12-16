"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, ChevronDown, ExternalLink, Eye, FileText, Filter, Link2, Loader2, Search, Sparkles, Trash2, Wand2 } from "lucide-react";

import { useI18n } from "@/app/context/I18nContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { errorMessage } from "@/lib/client/http";
import { ApplicationsApi, type PostingUpdate } from "./ApplicationsApi";
import { useAction } from "./useAction";
import {
  canImprove,
  FitBadge,
  POSTING_STATUSES,
  statusOptions,
  TaskBadge,
  type PostingRow,
  type PostingStatus,
  type Template,
} from "./shared";

const POLL_MS = 4000;

export default function ApplicationsBoard() {
  const { t } = useI18n();
  const [postings, setPostings] = useState<PostingRow[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Empty = every status.
  const [statusFilter, setStatusFilter] = useState<Set<PostingStatus>>(new Set());
  const [filterDraft, setFilterDraft] = useState<Set<PostingStatus>>(new Set());
  const [filterOpen, setFilterOpen] = useState(false);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [templateId, setTemplateId] = useState<string>("default");
  const [aiReview, setAiReview] = useState(false);
  const [importUrl, setImportUrl] = useState("");
  const { busy, error, setError, run } = useAction<"load" | "generate" | "letter" | "improve" | "evaluate" | "import" | "update">();

  const load = useCallback(async () => {
    try {
      setPostings(await ApplicationsApi.list());
      setError(null);
    } catch (loadError) {
      setError(errorMessage(loadError));
    }
  }, [setError]);

  useEffect(() => {
    void load();
    ApplicationsApi.templates()
      .then(setTemplates)
      .catch(() => setTemplates([]));
    ApplicationsApi.settings()
      .then((settings) => setAiReview(settings.aiReview))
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
    () => (postings ?? []).filter((posting) => statusFilter.size === 0 || statusFilter.has(posting.status)),
    [postings, statusFilter],
  );

  const generatable = (postings ?? []).filter((posting) => selected.has(posting.id) && !posting.latestCv).length;

  const patchPosting = async (id: string, changes: PostingUpdate) => {
    setPostings((current) => current?.map((posting) => (posting.id === id ? { ...posting, ...changes } : posting)) ?? null);
    const ok = await run("update", () => ApplicationsApi.update(id, changes));
    if (!ok) void load();
  };

  const toggleSelected = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // withLetter overrides each row's letter switch (used by the per-row menu).
  const generate = async (ids: Set<string> = selected, withLetter?: boolean) => {
    const items = (postings ?? [])
      // An offer that already has its CV is not generated again.
      .filter((posting) => ids.has(posting.id) && !posting.latestCv)
      .map((posting) => ({ id: posting.id, wantsCoverLetter: withLetter ?? posting.wantsCoverLetter }));
    if (!items.length) return;
    setNotice(null);
    await run("generate", async () => {
      const { queued } = await ApplicationsApi.generateCv(items, templateId === "default" ? null : templateId);
      setNotice(t("applications.generate_queued").replace("{queued}", String(queued)));
      if (ids === selected) setSelected(new Set());
      await load();
    });
  };

  const generateLetter = async (id: string) => {
    setNotice(null);
    await run("letter", async () => {
      await ApplicationsApi.generateLetter(id);
      setNotice(t("applications.letter_queued"));
      await load();
    });
  };

  const improve = async (id: string) => {
    setNotice(null);
    await run("improve", async () => {
      await ApplicationsApi.improve(id);
      setNotice(t("applications.improve.queued"));
      await load();
    });
  };

  const evaluateAgain = async (ids: Set<string> = selected) => {
    if (!ids.size) return;
    await run("evaluate", async () => {
      await ApplicationsApi.evaluate([...ids]);
      await load();
    });
  };

  const remove = async (id: string) => {
    if (!window.confirm(t("applications.delete_confirm"))) return;
    await run("update", async () => {
      await ApplicationsApi.remove(id);
      setSelected((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
      await load();
    });
  };

  const toggleAiReview = async (value: boolean) => {
    setAiReview(value);
    const ok = await run("update", () => ApplicationsApi.saveSettings({ aiReview: value }));
    if (!ok) setAiReview(!value);
  };

  const importOffer = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!importUrl.trim()) return;
    await run(
      "import",
      async () => {
        const data = await ApplicationsApi.importFromUrl(importUrl.trim());
        setNotice(
          data.alreadySaved ? t("applications.import.already") : t("applications.import.done").replace("{title}", data.title ?? ""),
        );
        setImportUrl("");
        await load();
      },
      t("applications.import.error"),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">{t("applications.title")}</h1>
          <p className="max-w-2xl text-slate-600">{t("applications.subtitle")}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link href="/insights">
              <BarChart3 className="h-4 w-4" />
              {t("insights.nav")}
            </Link>
          </Button>
          <Button asChild>
            <Link href="/buscar-trabajo">
              <Search className="h-4 w-4" />
              {t("applications.search_jobs")}
            </Link>
          </Button>
        </div>
      </div>

      <form onSubmit={importOffer} className="flex flex-col gap-2 sm:flex-row">
        <Input
          type="url"
          value={importUrl}
          onChange={(event) => setImportUrl(event.target.value)}
          placeholder={t("applications.import.placeholder")}
          aria-label={t("applications.import.placeholder")}
          className="bg-white"
        />
        <Button type="submit" disabled={busy === "import" || !importUrl.trim()} className="shrink-0">
          {busy === "import" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
          {t("applications.import.button")}
        </Button>
      </form>

      <Card className="border-slate-200">
        <CardContent className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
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
            <Button onClick={() => void generate()} disabled={!generatable || busy !== null}>
              {busy === "generate" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
              {busy === "generate" ? t("applications.generating") : t("applications.generate").replace("{count}", String(generatable))}
            </Button>
            <Button variant="outline" onClick={() => void evaluateAgain()} disabled={!selected.size || busy !== null}>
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
                    onCheckedChange={(checked) => setSelected(checked ? new Set(visible.map((posting) => posting.id)) : new Set())}
                  />
                </th>
                <th className="px-4 py-3">{t("applications.columns.offer")}</th>
                <th className="px-4 py-3">{t("applications.columns.fit")}</th>
                <th className="px-4 py-3">{t("applications.columns.letter")}</th>
                <th className="px-4 py-3">{t("applications.columns.cv")}</th>
                <th className="px-4 py-3">
                  <Popover
                    open={filterOpen}
                    onOpenChange={(open) => {
                      setFilterOpen(open);
                      if (open) setFilterDraft(new Set(statusFilter));
                    }}
                  >
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 uppercase tracking-wide hover:text-slate-900"
                        aria-label={t("applications.filter.title")}
                      >
                        {t("applications.columns.status")}
                        <Filter className={`h-3.5 w-3.5 ${statusFilter.size ? "fill-primary text-primary" : ""}`} />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-52 p-0 normal-case tracking-normal">
                      <div className="space-y-1 p-3">
                        {POSTING_STATUSES.map((status) => (
                          <label
                            key={status}
                            className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm text-slate-700 hover:bg-slate-50"
                          >
                            <Checkbox
                              checked={filterDraft.has(status)}
                              onCheckedChange={(checked) =>
                                setFilterDraft((current) => {
                                  const next = new Set(current);
                                  if (checked) next.add(status);
                                  else next.delete(status);
                                  return next;
                                })
                              }
                            />
                            {t(`applications.status.${status}`)}
                          </label>
                        ))}
                      </div>
                      <div className="flex items-center justify-between border-t border-slate-100 px-3 py-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={!filterDraft.size && !statusFilter.size}
                          onClick={() => {
                            setFilterDraft(new Set());
                            setStatusFilter(new Set());
                            setFilterOpen(false);
                          }}
                        >
                          {t("applications.filter.reset")}
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            setStatusFilter(new Set(filterDraft));
                            setFilterOpen(false);
                          }}
                        >
                          {t("applications.filter.apply")}
                        </Button>
                      </div>
                    </PopoverContent>
                  </Popover>
                </th>
                <th className="px-4 py-3">{t("applications.actions.title")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((posting) => {
                const evaluating = posting.tasks.some(
                  (task) => task.kind === "evaluate" && (task.state === "queued" || task.state === "running"),
                );
                const generating = posting.tasks.some(
                  (task) => task.kind === "generate" && (task.state === "queued" || task.state === "running"),
                );
                const writingLetter = posting.tasks.some(
                  (task) => task.kind === "letter" && (task.state === "queued" || task.state === "running"),
                );
                const improving = posting.tasks.some(
                  (task) => task.kind === "improve" && (task.state === "queued" || task.state === "running"),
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
                          onCheckedChange={(value) =>
                            void patchPosting(posting.id, {
                              wantsCoverLetter: value,
                            })
                          }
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
                            {posting.latestCv.hasLetter
                              ? `${t("applications.detail.cv")} + ${t("applications.detail.letter")}`
                              : t("applications.detail.cv")}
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
                        onValueChange={(value) => void patchPosting(posting.id, { status: value as PostingStatus })}
                      >
                        <SelectTrigger
                          className="h-8 w-36"
                          aria-label={`${t("applications.columns.status")}: ${posting.title}`}
                          title={posting.appliedAt ? undefined : t("applications.status_hint")}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {statusOptions(posting.status, posting.appliedAt).map((status) => (
                            <SelectItem key={status} value={status}>
                              {t(`applications.status.${status}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="outline" size="sm" aria-label={`${t("applications.actions.title")}: ${posting.title}`}>
                            {generating || writingLetter || improving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                            {t("applications.actions.title")}
                            <ChevronDown className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56">
                          {!posting.latestCv ? (
                            <>
                              <DropdownMenuItem
                                disabled={generating || busy !== null}
                                onSelect={() => void generate(new Set([posting.id]), false)}
                              >
                                <FileText className="h-4 w-4" />
                                {t("applications.actions.generate")}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                disabled={generating || busy !== null}
                                onSelect={() => void generate(new Set([posting.id]), true)}
                              >
                                <Wand2 className="h-4 w-4" />
                                {t("applications.actions.generate_letter")}
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                            </>
                          ) : null}
                          {posting.latestCv && !posting.latestCv.hasLetter ? (
                            <>
                              <DropdownMenuItem disabled={writingLetter} onSelect={() => void generateLetter(posting.id)}>
                                <Wand2 className="h-4 w-4" />
                                {t("applications.actions.letter_only")}
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                            </>
                          ) : null}
                          {posting.latestCv && canImprove(posting.latestCv.checks, posting.latestCv.hasLetter) ? (
                            <>
                              <DropdownMenuItem disabled={improving} onSelect={() => void improve(posting.id)}>
                                <Sparkles className="h-4 w-4" />
                                {t("applications.improve.button")}
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                            </>
                          ) : null}
                          <DropdownMenuItem asChild>
                            <Link href={`/postulaciones/${posting.id}`}>
                              <Eye className="h-4 w-4" />
                              {t("applications.details")}
                            </Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem asChild>
                            <a href={posting.url} target="_blank" rel="noreferrer noopener">
                              <ExternalLink className="h-4 w-4" />
                              {t("applications.open_offer")}
                            </a>
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            disabled={evaluating || busy !== null}
                            onSelect={() => void evaluateAgain(new Set([posting.id]))}
                          >
                            <Sparkles className="h-4 w-4" />
                            {t("applications.evaluate_again")}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-red-600 focus:bg-red-50 focus:text-red-700"
                            onSelect={() => void remove(posting.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                            {t("applications.delete")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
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
