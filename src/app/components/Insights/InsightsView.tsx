"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, GraduationCap, Loader2 } from "lucide-react";

import { useI18n } from "@/app/context/I18nContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FitBadge, POSTING_STATUSES } from "@/app/components/Applications/shared";
import { errorMessage } from "@/lib/client/http";
import { InsightsApi, type InsightsData, type PlanItem } from "./InsightsApi";


function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="border-slate-200">
      <CardContent className="space-y-1 p-5">
        <p className="text-sm text-slate-500">{label}</p>
        <p className="text-3xl font-semibold tracking-tight text-slate-900">{value}</p>
        {hint ? <p className="text-xs text-slate-500">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}

export default function InsightsView() {
  const { t, locale } = useI18n();
  const [data, setData] = useState<InsightsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<PlanItem[] | null>(null);
  const [planning, setPlanning] = useState(false);

  useEffect(() => {
    InsightsApi.get()
      .then(setData)
      .catch((loadError) => setError(errorMessage(loadError)));
  }, []);

  const makePlan = async () => {
    if (!data?.gaps.length) return;
    setPlanning(true);
    setError(null);
    try {
      setPlan(
        await InsightsApi.learningPlan(
          data.gaps.slice(0, 5).map(({ term, offers }) => ({ term, offers })),
          ["es", "en", "fr", "zh"].includes(locale) ? locale : "en",
        ),
      );
    } catch (planError) {
      setError(errorMessage(planError));
    } finally {
      setPlanning(false);
    }
  };

  if (!data) {
    return (
      <div className="flex justify-center py-24">
        {error ? <p className="text-red-700">{error}</p> : <Loader2 className="h-6 w-6 animate-spin text-slate-400" />}
      </div>
    );
  }

  const { stats } = data;
  const percent = (value: number | null) => (value === null ? "—" : `${value}%`);
  const maxWeek = Math.max(1, ...stats.weekly.map((week) => Math.max(week.saved, week.applied)));
  const weekLabel = (week: string) =>
    new Intl.DateTimeFormat(locale || "en", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(week));

  return (
    <div className="space-y-6">
      <Link href="/postulaciones" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-primary">
        <ArrowLeft className="h-4 w-4" />
        {t("applications.back")}
      </Link>
      <div className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-900">{t("insights.title")}</h1>
        <p className="max-w-2xl text-slate-600">{t("insights.subtitle")}</p>
      </div>
      {error ? <p className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p> : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t("insights.stats.applied")} value={String(stats.applied)} hint={t("insights.stats.of_saved").replace("{n}", String(stats.total))} />
        <Stat label={t("insights.stats.response_rate")} value={percent(stats.responseRate)} hint={t("insights.stats.responded").replace("{n}", String(stats.responded))} />
        <Stat label={t("insights.stats.interview_rate")} value={percent(stats.interviewRate)} />
        <Stat
          label={t("insights.stats.days_to_response")}
          value={stats.medianDaysToResponse === null ? "—" : String(stats.medianDaysToResponse)}
          hint={t("insights.stats.median")}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="border-slate-200">
          <CardHeader>
            <CardTitle className="text-lg">{t("insights.weekly.title")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex h-48 items-end gap-2" role="img" aria-label={t("insights.weekly.title")}>
              {stats.weekly.map((week) => (
                <div key={week.week} className="flex flex-1 flex-col items-center gap-1">
                  <div className="flex h-40 w-full items-end justify-center gap-0.5">
                    <div
                      className="w-1/2 rounded-t bg-slate-300"
                      style={{ height: `${(week.saved / maxWeek) * 100}%` }}
                      title={`${t("insights.weekly.saved")}: ${week.saved}`}
                    />
                    <div
                      className="w-1/2 rounded-t bg-primary"
                      style={{ height: `${(week.applied / maxWeek) * 100}%` }}
                      title={`${t("insights.weekly.applied")}: ${week.applied}`}
                    />
                  </div>
                  <span className="text-[10px] text-slate-500">{weekLabel(week.week)}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 flex gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-slate-300" />{t("insights.weekly.saved")}</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary" />{t("insights.weekly.applied")}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200">
          <CardHeader>
            <CardTitle className="text-lg">{t("insights.funnel.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <ul className="space-y-1.5">
              {POSTING_STATUSES.map((status) => (
                <li key={status} className="flex justify-between">
                  <span className="text-slate-600">{t(`applications.status.${status}`)}</span>
                  <span className="font-medium text-slate-900">{stats.byStatus[status] ?? 0}</span>
                </li>
              ))}
            </ul>
            <div className="space-y-1.5 border-t border-slate-100 pt-3">
              <p className="font-medium text-slate-900">{t("insights.funnel.avg_fit")}</p>
              {(["all", "applied", "interview"] as const).map((key) => (
                <div key={key} className="flex items-center justify-between">
                  <span className="text-slate-600">{t(`insights.funnel.fit_${key}`)}</span>
                  <FitBadge score={stats.avgFit[key]} />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="border-slate-200">
        <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
          <div className="space-y-1">
            <CardTitle className="text-lg">{t("insights.gaps.title")}</CardTitle>
            <p className="text-sm text-slate-500">{t("insights.gaps.subtitle").replace("{n}", String(data.evaluated))}</p>
          </div>
          {data.gaps.length ? (
            <Button variant="outline" onClick={makePlan} disabled={planning}>
              {planning ? <Loader2 className="h-4 w-4 animate-spin" /> : <GraduationCap className="h-4 w-4" />}
              {planning ? t("insights.plan.working") : t("insights.plan.button")}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3">
          {!data.profileComplete ? <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{t("insights.gaps.no_profile")}</p> : null}
          {data.gaps.length ? (
            <ol className="space-y-3">
              {data.gaps.map((gap, index) => (
                <li key={gap.term} className="rounded-lg border border-slate-200 p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-semibold text-slate-900">
                      <span className="mr-2 text-slate-400">{index + 1}.</span>
                      {gap.term}
                    </p>
                    <p className="text-sm text-slate-600">
                      {t("insights.gaps.count").replace("{offers}", String(gap.offers)).replace("{near}", String(gap.nearOffers))}
                    </p>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {gap.examples.map((example) => (
                      <Link
                        key={example.id}
                        href={`/postulaciones/${example.id}`}
                        className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs text-slate-700 hover:border-primary hover:text-primary"
                      >
                        {example.title}
                        {example.company ? ` · ${example.company}` : ""}
                        {example.fitScore !== null ? ` · ${example.fitScore}` : ""}
                      </Link>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-slate-500">{t("insights.gaps.empty")}</p>
          )}
        </CardContent>
      </Card>

      {plan ? (
        <Card className="border-slate-200">
          <CardHeader>
            <CardTitle className="text-lg">{t("insights.plan.title")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            {plan.map((item) => (
              <div key={item.skill} className="space-y-2 rounded-lg border border-slate-200 p-4 text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-semibold text-slate-900">{item.skill}</p>
                  <span className="text-xs text-slate-500">{t("insights.plan.weeks").replace("{n}", String(item.weeks))}</span>
                </div>
                <p className="text-slate-600">{item.why}</p>
                <ol className="list-decimal space-y-1 pl-5 text-slate-700">
                  {item.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
                <p className="rounded-md bg-emerald-50 p-2 text-emerald-800">
                  <span className="font-medium">{t("insights.plan.proof")}: </span>
                  {item.proof}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
