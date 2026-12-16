import { NextResponse } from "next/server";
import { notFound, withAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/utils";
import { enqueue } from "@/lib/pipeline/tasks";

/** Queues the interview preparation for one offer (likely questions with the candidate's evidence). */
export const POST = withAuth(
  async (_request: Request, { params }: { params: Promise<{ id: string }> }, userId: string) => {
    const { id } = await params;
    const posting = await prisma.jobPosting.findFirst({ where: { id, userId }, select: { id: true } });
    if (!posting) return notFound();
    const queued = await enqueue(userId, "interview", [posting.id]);
    return NextResponse.json({ queued });
  },
  { limit: "ai" },
);
