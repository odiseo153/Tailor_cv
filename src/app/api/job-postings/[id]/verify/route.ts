import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { notFound, withAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/utils";
import { fetchPublicPage } from "@/lib/safe-fetch";
import { atsJobState } from "@/lib/ats/import";

const CLOSED =
  /no longer (accepting|available|open)|job (is|has been) (closed|filled|removed)|this (job|position|posting) (has )?(expired|closed)|position (has been )?filled|ya no est[aá] disponible|oferta (cerrada|finalizada|expirada)|vacante (cerrada|cubierta)/i;

/** Checks whether the offer's link still opens and does not say the job is closed. */
export const POST = withAuth(async (_request: Request, { params }: { params: Promise<{ id: string }> }, userId: string) => {
  const { id } = await params;
  const posting = await prisma.jobPosting.findFirst({ where: { id, userId }, select: { url: true, signals: true } });
  if (!posting) return notFound();

  let state: "active" | "expired" | "uncertain";
  let detail: string;
  try {
    // On a known ATS its official feed answers better than the page (which may stay up when closed).
    const fromAts = await atsJobState(posting.url).catch(() => null);
    const page = fromAts ? null : await fetchPublicPage(posting.url);
    if (fromAts) {
      state = fromAts.state;
      detail = fromAts.detail;
    } else if (!page) {
      state = "uncertain";
      detail = "The link could not be opened";
    } else if (page.status === 404 || page.status === 410) {
      state = "expired";
      detail = `HTTP ${page.status}`;
    } else if (page.status >= 200 && page.status < 300) {
      const closed = page.text.match(CLOSED);
      state = closed ? "expired" : "active";
      detail = closed ? `The page says "${closed[0]}"` : `HTTP ${page.status}`;
    } else {
      state = "uncertain";
      detail = `HTTP ${page.status}`;
    }
  } catch (error) {
    state = "uncertain";
    detail = error instanceof Error ? error.message : "The link could not be opened";
  }

  const linkCheck = { state, detail, checkedAt: new Date().toISOString() };
  await prisma.jobPosting.update({
    where: { id },
    data: { signals: { ...((posting.signals as Record<string, unknown>) ?? {}), linkCheck } as Prisma.InputJsonValue },
  });
  return NextResponse.json({ linkCheck });
});
