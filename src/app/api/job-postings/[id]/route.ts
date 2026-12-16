import { NextResponse } from "next/server";
import { notFound, withAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/utils";
import { firstIssue, UpdatePostingSchema } from "@/lib/pipeline/schemas";
import { canSetStatus } from "@/lib/pipeline/status";

type Context = { params: Promise<{ id: string }> };

const RESPONSES = new Set(["interview", "offer", "rejected"]);

/** One offer with every CV generated for it and its pipeline tasks. */
export const GET = withAuth(async (_request: Request, { params }: Context, userId: string) => {
  const { id } = await params;
  const posting = await prisma.jobPosting.findFirst({
    where: { id, userId },
    include: {
      cvs: {
        orderBy: { createdAt: "desc" },
        select: { id: true, createdAt: true, updatedAt: true, html_data: true, coverLetterHtml: true, checks: true, cv_template_id: true },
      },
      tasks: {
        orderBy: { createdAt: "desc" },
        take: 20,
        select: { id: true, kind: true, state: true, error: true, attempts: true, createdAt: true, finishedAt: true },
      },
    },
  });
  if (!posting) return notFound();
  return NextResponse.json({ posting });
});

export const PATCH = withAuth(async (request: Request, { params }: Context, userId: string) => {
  const { id } = await params;
  const parsed = UpdatePostingSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
  const current = await prisma.jobPosting.findFirst({ where: { id, userId }, select: { appliedAt: true, respondedAt: true } });
  if (!current) return notFound();

  const { status, notes, wantsCoverLetter } = parsed.data;
  // "Applied" comes from generating the CV; before that only pending or discarded.
  if (status && !canSetStatus(status, current.appliedAt)) {
    return NextResponse.json({ error: "Generate the CV before changing this status" }, { status: 409 });
  }
  const posting = await prisma.jobPosting.update({
    where: { id },
    data: {
      ...(status ? { status } : {}),
      // The employer's first answer after applying, for the time-to-response statistic.
      ...(status && RESPONSES.has(status) && current.appliedAt && !current.respondedAt ? { respondedAt: new Date() } : {}),
      ...(notes !== undefined ? { notes } : {}),
      ...(wantsCoverLetter !== undefined ? { wantsCoverLetter } : {}),
    },
    select: { id: true, status: true, notes: true, wantsCoverLetter: true, appliedAt: true, respondedAt: true },
  });
  return NextResponse.json({ posting });
});

/** Deletes the offer and its tasks; its CVs stay in the history, unlinked. */
export const DELETE = withAuth(async (_request: Request, { params }: Context, userId: string) => {
  const { id } = await params;
  const { count } = await prisma.jobPosting.deleteMany({ where: { id, userId } });
  if (!count) return notFound();
  return NextResponse.json({ deleted: true });
});
