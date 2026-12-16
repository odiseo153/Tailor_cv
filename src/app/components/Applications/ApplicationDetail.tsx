"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Download, ExternalLink, Link2, Loader2, MessagesSquare, Pencil, Save, Sparkles, Wand2, X } from "lucide-react";

import { useI18n } from "@/app/context/I18nContext";
import { generatePdfViaBrowser } from "@/lib/puppeteer-pdf/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/lib/client/http";
import { ApplicationsApi, type PostingUpdate } from "./ApplicationsApi";
import { useAction } from "./useAction";
import {
  FitBadge,
  letterParagraphs,
  paragraphsToLetterHtml,
  canImprove,
  statusOptions,
  TaskBadge,
  type PostingDetail,
  type PostingStatus,
} from "./shared";

const POLL_MS = 4000;

function Chips({ items, tone }: { items: string[]; tone: string }) {
  if (!items.length) return <span className="text-sm text-slate-400">—</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <span key={item} className={`rounded-full border px-2 py-0.5 text-xs ${tone}`}>
          {item}
        </span>
      ))}
    </div>
  );
}

export default function ApplicationDetail({ id }: { id: string }) {
  const { t, locale } = useI18n();
  const [posting, setPosting] = useState<PostingDetail | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cvId, setCvId] = useState<string | null>(null);
  const [editingCv, setEditingCv] = useState(false);
  const [editingLetter, setEditingLetter] = useState(false);
  const [letterDraft, setLetterDraft] = useState("");
  const [notes, setNotes] = useState("");
  const { busy, error, setError, run } = useAction<"update" | "save" | "pdf" | "verify" | "generate" | "letter" | "improve" | "interview">();
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const load = useCallback(async () => {
    try {
      const data = await ApplicationsApi.get(id);
      setPosting(data);
      setNotes((current) => current || data.notes || "");
      setError(null);
    } catch (loadError) {
      setError(errorMessage(loadError));
    }
  }, [id, setError]);

  useEffect(() => {
    void load();
  }, [load]);

  const openTasks = posting?.tasks.filter((task) => task.state === "queued" || task.state === "running") ?? [];
  useEffect(() => {
    if (!openTasks.length || editingCv || editingLetter) return;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [openTasks.length, editingCv, editingLetter, load]);

  const cv = useMemo(
    () => posting?.cvs.find((version) => version.id === cvId) ?? posting?.cvs[0] ?? null,
    [posting, cvId],
  );

  const formatDate = (value: string) =>
    new Intl.DateTimeFormat(locale || "en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

  const patch = (changes: PostingUpdate) =>
    run("update", async () => {
      await ApplicationsApi.update(id, changes);
      await load();
    });

  const saveCv = async (body: { html?: string; coverLetterHtml?: string | null }) => {
    if (!cv) return;
    await run("save", async () => {
      await ApplicationsApi.saveCv(id, cv.id, body);
      setNotice(t("applications.detail.saved"));
      setEditingCv(false);
      setEditingLetter(false);
      await load();
    });
  };

  const startCvEdit = () => {
    const doc = iframeRef.current?.contentDocument;
    if (!doc) return;
    doc.designMode = "on";
    setEditingCv(true);
  };

  const cancelCvEdit = () => {
    const doc = iframeRef.current?.contentDocument;
    if (doc) doc.designMode = "off";
    setEditingCv(false);
    // Reload the saved HTML into the frame.
    if (iframeRef.current && cv) iframeRef.current.srcdoc = cv.html_data;
  };

  const saveCvEdit = () => {
    const doc = iframeRef.current?.contentDocument;
    if (!doc) return;
    doc.designMode = "off";
    void saveCv({ html: `<!DOCTYPE html>\n${doc.documentElement.outerHTML}` });
  };

  const downloadPdf = async () => {
    if (!cv) return;
    await run("pdf", async () => {
      const blob = await generatePdfViaBrowser(cv.html_data);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `CV - ${posting?.company || posting?.title || "TailorCV"}.pdf`.replace(/[\\/:*?"<>|]/g, "");
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    });
  };

  /** Runs a pipeline request, shows its notice and reloads the offer. */
  const queue = (key: "verify" | "generate" | "letter" | "improve" | "interview", request: () => Promise<unknown>, doneNotice?: string) => {
    setNotice(null);
    return run(key, async () => {
      await request();
      if (doneNotice) setNotice(doneNotice);
      await load();
    });
  };

  const verifyLink = () => queue("verify", () => ApplicationsApi.verifyLink(id));

  const generateCv = () =>
    queue(
      "generate",
      () => ApplicationsApi.generateCv([{ id, wantsCoverLetter: posting?.wantsCoverLetter ?? false }]),
      t("applications.generate_queued").replace("{queued}", "1"),
    );

  const generateLetter = () => queue("letter", () => ApplicationsApi.generateLetter(id), t("applications.letter_queued"));

  const improveCv = () => queue("improve", () => ApplicationsApi.improve(id), t("applications.improve.queued"));

  const prepareInterview = () => queue("interview", () => ApplicationsApi.prepareInterview(id));

  if (!posting) {
    return (
      <div className="flex justify-center py-24">
        {error ? <p className="text-red-700">{error}</p> : <Loader2 className="h-6 w-6 animate-spin text-slate-400" />}
      </div>
    );
  }

  const fit = posting.fitData;
  const checks = cv?.checks ?? null;
  const letter = letterParagraphs(cv?.coverLetterHtml);
  const linkCheck = posting.signals?.linkCheck;
  const interviewPending = openTasks.some((task) => task.kind === "interview");
  const improvePending = busy === "improve" || openTasks.some((task) => task.kind === "improve");
  const isLatestCv = Boolean(cv && cv.id === posting.cvs[0]?.id);
  const previousAttempt = checks?.improvedFrom
    ? posting.cvs.find((version) => version.id === checks.improvedFrom)?.checks?.improveAttempt
    : undefined;
  const letterPending = busy === "letter" || openTasks.some((task) => task.kind === "letter");
  const generatePending = busy === "generate" || openTasks.some((task) => task.kind === "generate");

  return (
    <div className="space-y-6">
      <Link href="/postulaciones" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-primary">
        <ArrowLeft className="h-4 w-4" />
        {t("applications.back")}
      </Link>

      <Card className="border-slate-200">
        <CardContent className="flex flex-col gap-5 p-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold text-slate-900">{posting.title}</h1>
            <p className="text-slate-600">
              {[posting.company, posting.location, posting.isRemote ? "Remote" : null, posting.salary].filter(Boolean).join(" · ")}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {posting.source ? <Badge variant="outline">{posting.source}</Badge> : null}
              {posting.signals?.careerLevel ? <Badge variant="outline">{t(`job_search.levels.${posting.signals.careerLevel}`)}</Badge> : null}
              {posting.signals?.legitimacy ? (
                <Badge variant="outline" title={posting.signals.legitimacyReasons?.join(" ")}>
                  {t(`job_search.signals.${posting.signals.legitimacy === "uncertain" ? "uncertain_legit" : posting.signals.legitimacy}`)}
                </Badge>
              ) : null}
              {linkCheck ? (
                <Badge
                  variant="outline"
                  className={linkCheck.state === "expired" ? "border-red-200 bg-red-50 text-red-700" : linkCheck.state === "active" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : ""}
                  title={`${linkCheck.detail} · ${formatDate(linkCheck.checkedAt)}`}
                >
                  {t("applications.detail.link_check").replace(
                    "{state}",
                    t(`job_search.signals.${linkCheck.state === "uncertain" ? "uncertain_live" : linkCheck.state}`),
                  )}
                </Badge>
              ) : null}
              {posting.tasks
                .filter((task) => task.state !== "done")
                .slice(0, 3)
                .map((task) => (
                  <TaskBadge key={task.id} task={task} t={t} />
                ))}
            </div>
            {posting.appliedAt ? (
              <p className="text-sm text-emerald-700">
                {t("applications.detail.applied_on").replace("{date}", formatDate(posting.appliedAt))}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={posting.status} onValueChange={(value) => void patch({ status: value as PostingStatus })}>
              <SelectTrigger className="w-40" aria-label={t("applications.columns.status")}>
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
            <Button variant="outline" onClick={verifyLink} disabled={busy === "verify"}>
              {busy === "verify" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
              {busy === "verify" ? t("applications.verifying") : t("applications.verify_link")}
            </Button>
            <Button asChild>
              <a href={posting.url} target="_blank" rel="noreferrer noopener">
                {t("applications.open_offer")}
                <ExternalLink className="h-4 w-4" />
              </a>
            </Button>
          </div>
        </CardContent>
      </Card>

      {notice ? <p className="rounded-lg bg-sky-50 px-4 py-2 text-sm text-sky-800">{notice}</p> : null}
      {error ? <p className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <Card className="border-slate-200">
            <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
              <CardTitle className="text-lg">{t("applications.detail.cv")}</CardTitle>
              <div className="flex flex-wrap items-center gap-2">
                {!cv ? (
                  <>
                    <div className="flex items-center gap-2">
                      <Switch
                        id="detail-letter"
                        checked={posting.wantsCoverLetter}
                        onCheckedChange={(value) => {
                          setPosting((current) => (current ? { ...current, wantsCoverLetter: value } : current));
                          void patch({ wantsCoverLetter: value });
                        }}
                      />
                      <label htmlFor="detail-letter" className="text-sm text-slate-700">
                        {t("applications.detail.letter")}
                      </label>
                    </div>
                    <Button size="sm" variant={cv ? "outline" : "default"} onClick={generateCv} disabled={generatePending}>
                      {generatePending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
                      {generatePending
                        ? t("applications.actions.generating")
                        : cv
                          ? t("applications.actions.regenerate")
                          : posting.wantsCoverLetter
                            ? t("applications.actions.generate_letter")
                            : t("applications.actions.generate")}
                    </Button>
                  </>
                ) : null}
              {cv ? (
                <div className="flex flex-wrap items-center gap-2">
                  {posting.cvs.length > 1 ? (
                    <Select value={cv.id} onValueChange={(value) => setCvId(value)} disabled={editingCv}>
                      <SelectTrigger className="h-8 w-52" aria-label={t("applications.detail.versions")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {posting.cvs.map((version, index) => (
                          <SelectItem key={version.id} value={version.id}>
                            {t("applications.detail.versions")} {posting.cvs.length - index} · {formatDate(version.createdAt)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : null}
                  {editingCv ? (
                    <>
                      <Button size="sm" onClick={saveCvEdit} disabled={busy === "save"}>
                        <Save className="h-4 w-4" />
                        {t("applications.detail.save")}
                      </Button>
                      <Button size="sm" variant="outline" onClick={cancelCvEdit}>
                        <X className="h-4 w-4" />
                        {t("applications.detail.cancel")}
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button size="sm" variant="outline" onClick={startCvEdit}>
                        <Pencil className="h-4 w-4" />
                        {t("applications.detail.edit")}
                      </Button>
                      <Button size="sm" variant="outline" onClick={downloadPdf} disabled={busy === "pdf"}>
                        {busy === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                        {t("applications.detail.download_pdf")}
                      </Button>
                    </>
                  )}
                </div>
              ) : null}
              </div>
            </CardHeader>
            <CardContent>
              {cv ? (
                <iframe
                  key={cv.id + cv.updatedAt}
                  ref={iframeRef}
                  srcDoc={cv.html_data}
                  sandbox="allow-same-origin"
                  title={t("applications.detail.cv")}
                  className={`h-[1100px] w-full rounded-lg border bg-white ${editingCv ? "border-primary ring-2 ring-primary/30" : "border-slate-200"}`}
                />
              ) : (
                <p className="text-sm text-slate-500">{t("applications.detail.no_cv")}</p>
              )}
            </CardContent>
          </Card>

          {cv ? (
            <Card className="border-slate-200">
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-lg">{t("applications.detail.letter")}</CardTitle>
                {editingLetter ? (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      disabled={busy === "save"}
                      onClick={() => void saveCv({ coverLetterHtml: letterDraft.trim() ? paragraphsToLetterHtml(letterDraft) : null })}
                    >
                      <Save className="h-4 w-4" />
                      {t("applications.detail.save")}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setEditingLetter(false)}>
                      <X className="h-4 w-4" />
                      {t("applications.detail.cancel")}
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setLetterDraft(letter.join("\n\n"));
                      setEditingLetter(true);
                    }}
                  >
                    <Pencil className="h-4 w-4" />
                    {t("applications.detail.edit")}
                  </Button>
                )}
              </CardHeader>
              <CardContent>
                {editingLetter ? (
                  <Textarea value={letterDraft} onChange={(event) => setLetterDraft(event.target.value)} rows={16} />
                ) : letter.length ? (
                  <div className="space-y-3 leading-7 text-slate-800">
                    {letter.map((paragraph, index) => (
                      <p key={index} className="whitespace-pre-line">
                        {paragraph}
                      </p>
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-slate-500">{t("applications.detail.no_letter")}</p>
                    {cv.id === posting.cvs[0]?.id ? (
                      <Button size="sm" onClick={generateLetter} disabled={letterPending}>
                        {letterPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
                        {letterPending ? t("applications.actions.generating") : t("applications.actions.letter_only")}
                      </Button>
                    ) : null}
                  </div>
                )}
              </CardContent>
            </Card>
          ) : null}

          <Card className="border-slate-200">
            <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
              <CardTitle className="text-lg">{t("applications.interview.title")}</CardTitle>
              <Button
                size="sm"
                variant="outline"
                onClick={prepareInterview}
                disabled={busy === "interview" || interviewPending}
              >
                {busy === "interview" || interviewPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessagesSquare className="h-4 w-4" />}
                {posting.interviewPrep ? t("applications.interview.again") : t("applications.interview.prepare")}
              </Button>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {interviewPending ? (
                <p className="text-slate-500">{t("applications.interview.pending")}</p>
              ) : !posting.interviewPrep ? (
                <p className="text-slate-500">{t("applications.interview.empty")}</p>
              ) : (
                <>
                  {posting.interviewPrep.questions.map((item, index) => (
                    <details key={index} className="group rounded-lg border border-slate-200 p-3 open:bg-slate-50">
                      <summary className="flex cursor-pointer list-none items-start gap-2 font-medium text-slate-900">
                        <span className="text-slate-400">{index + 1}.</span>
                        <span className="flex-1">{item.question}</span>
                        <Badge variant="outline" className="shrink-0 font-normal">
                          {t(`applications.interview.kind.${item.kind}`)}
                        </Badge>
                      </summary>
                      <div className="mt-3 space-y-2 pl-6 text-slate-700">
                        {item.why ? <p className="text-slate-500">{item.why}</p> : null}
                        {item.evidence.length ? (
                          <div>
                            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{t("applications.interview.evidence")}</p>
                            <ul className="list-disc space-y-1 pl-5">
                              {item.evidence.map((fact) => (
                                <li key={fact}>{fact}</li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                        {item.approach ? (
                          <div>
                            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{t("applications.interview.approach")}</p>
                            <p>{item.approach}</p>
                          </div>
                        ) : null}
                        {item.gap ? (
                          <p className="rounded-md bg-amber-50 p-2 text-amber-800">
                            <span className="font-medium">{t("applications.interview.gap")}: </span>
                            {item.gap}
                          </p>
                        ) : null}
                      </div>
                    </details>
                  ))}
                  {posting.interviewPrep.questionsToAsk.length ? (
                    <div className="space-y-1 pt-2">
                      <p className="font-medium text-slate-900">{t("applications.interview.to_ask")}</p>
                      <ul className="list-disc space-y-1 pl-5 text-slate-700">
                        {posting.interviewPrep.questionsToAsk.map((question) => (
                          <li key={question}>{question}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  <p className="text-xs text-slate-400">
                    {posting.interviewPrep.model} · {formatDate(posting.interviewPrep.generatedAt)}
                  </p>
                </>
              )}
            </CardContent>
          </Card>

          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="text-lg">{t("applications.detail.description")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="max-h-[600px] overflow-y-auto whitespace-pre-wrap text-sm leading-6 text-slate-700">
                {posting.description}
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="border-slate-200">
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-lg">{t("applications.detail.fit")}</CardTitle>
              <FitBadge score={posting.fitScore} />
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              {fit ? (
                <>
                  {fit.injectionFlags?.length ? (
                    <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-amber-800">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      {t("applications.detail.injection").replace("{flags}", fit.injectionFlags.join(", "))}
                    </p>
                  ) : null}
                  <p className="text-slate-700">{fit.summary}</p>
                  <div className="space-y-1">
                    <p className="font-medium text-slate-900">{t("applications.detail.strengths")}</p>
                    <ul className="list-disc space-y-1 pl-5 text-slate-700">
                      {fit.strengths.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-1">
                    <p className="font-medium text-slate-900">{t("applications.detail.gaps")}</p>
                    <ul className="list-disc space-y-1 pl-5 text-slate-700">
                      {fit.gaps.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                  <p className="text-slate-600">
                    <span className="font-medium text-slate-900">{t("applications.detail.letter_reason")}: </span>
                    {fit.coverLetterReason || "—"}
                  </p>
                  <p className="text-xs text-slate-400">
                    {fit.model} · {formatDate(fit.evaluatedAt)}
                  </p>
                </>
              ) : (
                <p className="text-slate-500">{openTasks.some((task) => task.kind === "evaluate") ? t("applications.fit_pending") : t("applications.fit_none")}</p>
              )}
            </CardContent>
          </Card>

          {cv ? (
            <Card className="border-slate-200">
              <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
                <CardTitle className="text-lg">{t("applications.detail.checks")}</CardTitle>
                {isLatestCv && (improvePending || canImprove(checks, Boolean(cv.coverLetterHtml))) ? (
                  <Button size="sm" onClick={improveCv} disabled={improvePending} title={t("applications.improve.hint")}>
                    {improvePending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    {improvePending ? t("applications.improve.running") : t("applications.improve.button")}
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                {previousAttempt ? (
                  <p className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800">
                    {t("applications.improve.improved")
                      .replace("{before}", String(previousAttempt.before))
                      .replace("{after}", String(previousAttempt.after))}
                  </p>
                ) : null}
                {checks?.improveAttempt && !checks.improveAttempt.kept && !improvePending ? (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">
                    {checks.improveAttempt.rounds
                      ? t("applications.improve.not_better").replace("{score}", String(checks.improveAttempt.before))
                      : t("applications.improve.nothing")}
                  </p>
                ) : null}
                {checks?.improveAttempt?.kept && !isLatestCv ? (
                  <p className="rounded-lg bg-sky-50 px-3 py-2 text-sky-800">{t("applications.improve.superseded")}</p>
                ) : null}
                {checks ? (
                  <>
                    <div className="space-y-2">
                      <p className="font-medium text-slate-900">
                        {t("applications.detail.keywords")}: {checks.keywords.score}%
                      </p>
                      <p className="text-xs text-slate-500">{t("applications.detail.matched")}</p>
                      <Chips items={checks.keywords.matched} tone="border-emerald-200 bg-emerald-50 text-emerald-800" />
                      <p className="text-xs text-slate-500">{t("applications.detail.missing_supported")}</p>
                      <Chips items={checks.keywords.missingSupported} tone="border-amber-200 bg-amber-50 text-amber-800" />
                      <p className="text-xs text-slate-500">{t("applications.detail.keyword_gaps")}</p>
                      <Chips items={checks.keywords.gaps} tone="border-slate-200 bg-slate-50 text-slate-600" />
                    </div>
                    <div className="space-y-1">
                      <p className="font-medium text-slate-900">{t("applications.detail.claims")}</p>
                      {checks.clean ? (
                        <p className="text-emerald-700">{t("applications.detail.claims_clean")}</p>
                      ) : (
                        <Chips
                          items={[
                            ...(checks.keywords.unsupportedInCv ?? []),
                            ...checks.claims.numbers,
                            ...checks.claims.certifications,
                            ...checks.claims.years,
                          ]}
                          tone="border-red-200 bg-red-50 text-red-700"
                        />
                      )}
                    </div>
                    {checks.quality ? (
                      <div className="space-y-1">
                        <p className="font-medium text-slate-900">
                          {t("applications.detail.quality")}
                          {checks.quality.letterWords !== null
                            ? ` · ${t("applications.detail.letter_words").replace("{n}", String(checks.quality.letterWords))}`
                            : ""}
                        </p>
                        {checks.quality.defects.length ? (
                          <ul className="list-disc space-y-1 pl-5 text-amber-800">
                            {checks.quality.defects.map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-emerald-700">{t("applications.detail.quality_clean")}</p>
                        )}
                      </div>
                    ) : null}
                    {checks.review ? (
                      <div className="space-y-2 border-t border-slate-100 pt-3">
                        <p className="font-medium text-slate-900">
                          {t("applications.detail.review")}: {checks.review.total}/100 ·{" "}
                          {t(`applications.detail.review_verdict.${checks.review.verdict}`)}
                        </p>
                        {checks.review.fabrications.length ? (
                          <>
                            <p className="text-xs text-slate-500">{t("applications.detail.fabrications")}</p>
                            <ul className="list-disc space-y-1 pl-5 text-red-700">
                              {checks.review.fabrications.map((item) => (
                                <li key={item}>{item}</li>
                              ))}
                            </ul>
                          </>
                        ) : null}
                        {checks.review.fixes.length ? (
                          <>
                            <p className="text-xs text-slate-500">{t("applications.detail.fixes")}</p>
                            <ul className="list-disc space-y-1 pl-5 text-slate-700">
                              {checks.review.fixes.map((item) => (
                                <li key={item}>{item}</li>
                              ))}
                            </ul>
                          </>
                        ) : null}
                      </div>
                    ) : checks.reviewError ? (
                      <p className="text-xs text-amber-700">{checks.reviewError}</p>
                    ) : null}
                  </>
                ) : (
                  <p className="inline-flex items-center gap-2 text-slate-500">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t("applications.detail.checks_pending")}
                  </p>
                )}
              </CardContent>
            </Card>
          ) : null}

          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="text-lg">{t("applications.detail.notes")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <Textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder={t("applications.detail.notes_placeholder")}
                rows={5}
                maxLength={5000}
              />
              <Button
                size="sm"
                variant="outline"
                disabled={notes === (posting.notes ?? "")}
                onClick={() => void patch({ notes })}
              >
                <Save className="h-4 w-4" />
                {t("applications.detail.save")}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
