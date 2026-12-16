import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/utils";
import { importJobFromUrl } from "@/lib/ats/import";
import { enqueue } from "@/lib/pipeline/tasks";
import { firstIssue, ImportJobSchema } from "@/lib/pipeline/schemas";

/**
 * Saves an offer from its link (any careers page; Greenhouse, Lever, Ashby, SmartRecruiters,
 * Workable and Recruitee through their official feeds) and queues its evaluation.
 */
export const POST = withAuth(
  async (request: Request, _context: unknown, userId: string) => {
    const parsed = ImportJobSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
    const { url, evaluate } = parsed.data;

    const existing = await prisma.jobPosting.findFirst({ where: { userId, url }, select: { id: true } });
    if (existing) return NextResponse.json({ id: existing.id, alreadySaved: true });

    let job;
    try {
      job = await importJobFromUrl(url);
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "The offer could not be read" },
        { status: 422 },
      );
    }

    // The feed may give a canonical link that is already saved.
    const posting = await prisma.jobPosting.upsert({
      where: { userId_url: { userId, url: job.url } },
      update: {},
      create: {
        userId,
        url: job.url,
        title: job.title.slice(0, 300),
        company: job.company?.slice(0, 200) ?? null,
        location: job.location?.slice(0, 200) ?? null,
        isRemote: job.isRemote,
        source: job.source,
        postedAt: job.postedAt,
        description: job.description.slice(0, 60_000),
      },
      select: { id: true, title: true, company: true, fitScore: true },
    });
    if (evaluate && posting.fitScore === null) await enqueue(userId, "evaluate", [posting.id]);
    return NextResponse.json({ id: posting.id, title: posting.title, company: posting.company, alreadySaved: false });
  },
  { limit: "file" },
);
