import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/utils";
import { enqueue } from "@/lib/pipeline/tasks";
import { firstIssue, IdsSchema } from "@/lib/pipeline/schemas";

/** Queues a (re)evaluation of the user's offers. */
export const POST = withAuth(async (request: Request, _context: unknown, userId: string) => {
  const parsed = IdsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
  const owned = await prisma.jobPosting.findMany({ where: { userId, id: { in: parsed.data.ids } }, select: { id: true } });
  const queued = await enqueue(userId, "evaluate", owned.map((posting) => posting.id));
  return NextResponse.json({ queued });
}, { limit: "ai" });
