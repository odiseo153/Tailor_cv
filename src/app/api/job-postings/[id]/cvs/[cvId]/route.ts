import { NextResponse } from "next/server";
import { notFound, withAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/utils";
import { validateGeneratedCvHtml } from "@/lib/cv-html-validation";
import { sanitizeLetterHtml } from "@/lib/pipeline/prompts";
import { enqueue } from "@/lib/pipeline/tasks";
import { firstIssue, UpdateCvSchema } from "@/lib/pipeline/schemas";

type Context = { params: Promise<{ id: string; cvId: string }> };

/** Saves an edited CV or cover letter and re-runs its checks. */
export const PATCH = withAuth(async (request: Request, { params }: Context, userId: string) => {
  const { id, cvId } = await params;
  const parsed = UpdateCvSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
  const cv = await prisma.cv_histories.findFirst({ where: { id: cvId, userId, jobPostingId: id }, select: { id: true } });
  if (!cv) return notFound();

  let html: string | undefined;
  let coverLetterHtml: string | null | undefined;
  try {
    if (parsed.data.html !== undefined) html = validateGeneratedCvHtml(parsed.data.html);
    if (parsed.data.coverLetterHtml !== undefined) {
      coverLetterHtml = parsed.data.coverLetterHtml?.trim() ? sanitizeLetterHtml(parsed.data.coverLetterHtml) : null;
    }
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid document" }, { status: 400 });
  }

  await prisma.cv_histories.update({
    where: { id: cvId },
    data: { ...(html !== undefined ? { html_data: html } : {}), ...(coverLetterHtml !== undefined ? { coverLetterHtml } : {}) },
  });
  await enqueue(userId, "analyze", [id], { cvId });
  return NextResponse.json({ saved: true });
});
