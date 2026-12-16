import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/utils";
import { computeInsights } from "@/lib/insights";
import { flattenText } from "@/lib/pipeline/checks";
import { loadCandidate } from "@/lib/pipeline/candidate";

/** The skills that keep blocking the user's offers and how the applications are going (no AI). */
export const GET = withAuth(async (_request: Request, _context: unknown, userId: string) => {
  const postings = await prisma.jobPosting.findMany({
    where: { userId },
    select: {
      id: true, title: true, company: true, location: true, status: true, fitScore: true, jobAnalysis: true,
      createdAt: true, appliedAt: true, respondedAt: true,
    },
  });
  // An empty profile means every offer term is a gap; the page then asks to fill the profile.
  const candidate = await loadCandidate(userId).catch(() => null);
  const insights = computeInsights(postings, candidate ? flattenText(candidate.profile) : "");
  return NextResponse.json({ ...insights, profileComplete: Boolean(candidate) });
});
