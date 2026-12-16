import { NextResponse } from "next/server";
import { notFound, withAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/utils";
import { hasIssues, improvementIssues, type ReviewedChecks } from "@/lib/pipeline/improve";
import { enqueue, type ImprovePayload } from "@/lib/pipeline/tasks";

/** Queues the quality loop on the offer's latest CV: revise with its fixes, keep it only if better. */
export const POST = withAuth(
  async (_request: Request, { params }: { params: Promise<{ id: string }> }, userId: string) => {
    const { id } = await params;
    const posting = await prisma.jobPosting.findFirst({ where: { id, userId }, select: { id: true } });
    if (!posting) return notFound();
    const cv = await prisma.cv_histories.findFirst({
      where: { jobPostingId: posting.id, userId },
      orderBy: { createdAt: "desc" },
      select: { id: true, checks: true, coverLetterHtml: true },
    });
    if (!cv) return NextResponse.json({ error: "Generate the CV first" }, { status: 409 });
    if (!cv.checks) return NextResponse.json({ error: "The CV is still being checked" }, { status: 409 });
    const issues = improvementIssues(cv.checks as unknown as ReviewedChecks, Boolean(cv.coverLetterHtml));
    if (!hasIssues(issues)) return NextResponse.json({ error: "Nothing to improve: the checks found no issues" }, { status: 409 });
    const queued = await enqueue(userId, "improve", [posting.id], { cvId: cv.id } satisfies ImprovePayload);
    return NextResponse.json({ queued });
  },
  { limit: "ai" },
);
