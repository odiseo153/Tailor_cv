import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { withAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/utils";
import { enqueue } from "@/lib/pipeline/tasks";
import { firstIssue, SaveJobsSchema } from "@/lib/pipeline/schemas";

/** The user's saved offers, newest first, with the latest CV and the pipeline tasks still open. */
export const GET = withAuth(async (_request: Request, _context: unknown, userId: string) => {
  const postings = await prisma.jobPosting.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true, url: true, title: true, company: true, location: true, isRemote: true, source: true,
      salary: true, postedAt: true, signals: true, status: true, fitScore: true, fitData: true,
      wantsCoverLetter: true, appliedAt: true, createdAt: true,
      cvs: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { id: true, createdAt: true, checks: true, coverLetterHtml: true },
      },
      tasks: {
        where: { OR: [{ state: { in: ["queued", "running"] } }, { state: "failed", finishedAt: { gte: new Date(Date.now() - 86_400_000) } }] },
        orderBy: { createdAt: "desc" },
        select: { id: true, kind: true, state: true, error: true, attempts: true },
      },
    },
  });
  return NextResponse.json({
    postings: postings.map(({ cvs, ...posting }) => ({
      ...posting,
      latestCv: cvs[0]
        ? { id: cvs[0].id, createdAt: cvs[0].createdAt, checks: cvs[0].checks, hasLetter: Boolean(cvs[0].coverLetterHtml) }
        : null,
    })),
  });
});

/** Saves offers from a search (one per link; saving again keeps the existing one) and queues their evaluation. */
export const POST = withAuth(async (request: Request, _context: unknown, userId: string) => {
  const parsed = SaveJobsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
  const { jobs, evaluate } = parsed.data;

  await prisma.jobPosting.createMany({
    skipDuplicates: true,
    data: jobs.map((job) => ({
      userId,
      url: job.jobUrl,
      title: job.title,
      company: job.companyName,
      location: job.locationLabel,
      isRemote: job.isRemote,
      source: job.source,
      salary: job.salaryLabel,
      postedAt: job.postedAt,
      description: job.description,
      signals: (job.signals ?? undefined) as Prisma.InputJsonValue | undefined,
    })),
  });
  const saved = await prisma.jobPosting.findMany({
    where: { userId, url: { in: jobs.map((job) => job.jobUrl) } },
    select: { id: true, fitScore: true },
  });
  const queued = evaluate
    ? await enqueue(userId, "evaluate", saved.filter((posting) => posting.fitScore === null).map((posting) => posting.id))
    : 0;
  return NextResponse.json({ saved: saved.length, queued, ids: saved.map((posting) => posting.id) });
});
