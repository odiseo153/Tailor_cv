import { NextResponse } from "next/server";
import { notFound, withAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/utils";
import { enqueue, type LetterPayload } from "@/lib/pipeline/tasks";

/** Queues a cover letter for the offer's latest CV, when that CV was generated without one. */
export const POST = withAuth(
  async (_request: Request, { params }: { params: Promise<{ id: string }> }, userId: string) => {
    const { id } = await params;
    const posting = await prisma.jobPosting.findFirst({ where: { id, userId }, select: { id: true } });
    if (!posting) return notFound();
    const cv = await prisma.cv_histories.findFirst({
      where: { jobPostingId: posting.id, userId },
      orderBy: { createdAt: "desc" },
      select: { id: true, coverLetterHtml: true },
    });
    if (!cv) return NextResponse.json({ error: "Generate the CV first" }, { status: 409 });
    if (cv.coverLetterHtml) return NextResponse.json({ error: "This CV already has a cover letter" }, { status: 409 });
    const queued = await enqueue(userId, "letter", [posting.id], { cvId: cv.id } satisfies LetterPayload);
    return NextResponse.json({ queued });
  },
  { limit: "ai" },
);
