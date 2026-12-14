import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/utils";

export const GET = withAuth(async (_request: Request, _context: unknown, userId: string) => {
  const preferences = await prisma.cvPreferences.findUnique({ where: { userId }, select: { pipelineAiReview: true } });
  return NextResponse.json({ aiReview: preferences?.pipelineAiReview ?? false });
});

const Body = z.object({ aiReview: z.boolean() });

/** The AI reviewer is optional: it scores each generated application at the cost of one more call. */
export const PUT = withAuth(async (request: Request, _context: unknown, userId: string) => {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "aiReview must be true or false" }, { status: 400 });
  const preferences = await prisma.cvPreferences.upsert({
    where: { userId },
    create: { userId, pipelineAiReview: parsed.data.aiReview },
    update: { pipelineAiReview: parsed.data.aiReview },
    select: { pipelineAiReview: true },
  });
  return NextResponse.json({ aiReview: preferences.pipelineAiReview });
});
