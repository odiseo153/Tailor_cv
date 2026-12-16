import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/utils";
import { enqueue } from "@/lib/pipeline/tasks";
import { firstIssue, GenerateSchema } from "@/lib/pipeline/schemas";

/**
 * Queues a CV (and a cover letter where its switch is on) for each selected offer,
 * all with the same template.
 */
export const POST = withAuth(async (request: Request, _context: unknown, userId: string) => {
  const parsed = GenerateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
  const { items, templateId } = parsed.data;

  if (templateId) {
    const template = await prisma.cv_templates.findFirst({
      where: { id: templateId, OR: [{ authorId: null }, { authorId: userId }] },
      select: { id: true },
    });
    if (!template) return NextResponse.json({ error: "Template not found" }, { status: 400 });
  }

  const owned = await prisma.jobPosting.findMany({
    where: { userId, id: { in: items.map((item) => item.id) } },
    select: { id: true, appliedAt: true },
  });
  const ownedIds = new Set(owned.map((posting) => posting.id));
  const now = new Date();
  for (const item of items.filter((item) => ownedIds.has(item.id))) {
    const posting = owned.find((p) => p.id === item.id)!;
    await prisma.jobPosting.update({
      where: { id: item.id },
      // Generating the CV is the moment the user applies: the offer moves to "applied".
      data: { wantsCoverLetter: item.wantsCoverLetter, ...(posting.appliedAt ? {} : { status: "applied", appliedAt: now }) },
    });
  }
  const queued = await enqueue(userId, "generate", [...ownedIds], { templateId: templateId ?? null });
  return NextResponse.json({ queued });
}, { limit: "ai" });
