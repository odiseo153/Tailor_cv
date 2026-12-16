import "server-only";

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/utils";

export type TaskKind = "evaluate" | "generate" | "letter" | "improve" | "analyze" | "interview";
export type TaskState = "queued" | "running" | "done" | "failed";

export type GeneratePayload = { templateId?: string | null; language?: string };
export type AnalyzePayload = { cvId: string };
/** A cover letter added to a CV that was generated without one. */
export type LetterPayload = { cvId: string };
/** Quality loop on one CV version. */
export type ImprovePayload = { cvId: string };

export const MAX_ATTEMPTS = 3;
/** A task left "running" this long (the server restarted mid-task) is claimed again. */
const STALE_MS = 10 * 60 * 1000;

/**
 * Queues one task per posting, unless one of that kind is already waiting or running
 * for it (a double click does not pay twice).
 */
export async function enqueue(
  userId: string,
  kind: TaskKind,
  jobPostingIds: string[],
  payload?: Prisma.InputJsonValue,
): Promise<number> {
  if (!jobPostingIds.length) return 0;
  const busy = await prisma.task.findMany({
    where: { userId, kind, jobPostingId: { in: jobPostingIds }, state: { in: ["queued", "running"] } },
    select: { jobPostingId: true },
  });
  const skip = new Set(busy.map((task) => task.jobPostingId));
  const ids = jobPostingIds.filter((id) => !skip.has(id));
  if (!ids.length) return 0;
  const result = await prisma.task.createMany({
    data: ids.map((jobPostingId) => ({ userId, kind, jobPostingId, payload })),
  });
  return result.count;
}

/**
 * Takes the next due task. FOR UPDATE SKIP LOCKED lets several workers (or server
 * instances) share the table without running a task twice.
 */
export async function claimNext() {
  const staleBefore = new Date(Date.now() - STALE_MS);
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "Task" SET state = 'running', "startedAt" = now(), attempts = attempts + 1
    WHERE id = (
      SELECT id FROM "Task"
      WHERE (state = 'queued' AND "runAfter" <= now())
         OR (state = 'running' AND "startedAt" < ${staleBefore})
      ORDER BY "createdAt"
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id`;
  if (!rows.length) return null;
  return prisma.task.findUnique({ where: { id: rows[0].id } });
}

export async function markDone(id: string) {
  await prisma.task.update({ where: { id }, data: { state: "done", finishedAt: new Date(), error: null } });
}

/** Retries with backoff (30 s, 2 min) unless the error is permanent or attempts ran out. */
export async function markFailed(id: string, attempts: number, error: unknown, permanent = false) {
  const message = (error instanceof Error ? error.message : String(error)).slice(0, 2000);
  const retry = !permanent && attempts < MAX_ATTEMPTS;
  await prisma.task.update({
    where: { id },
    data: retry
      ? { state: "queued", error: message, runAfter: new Date(Date.now() + 30_000 * 4 ** (attempts - 1)) }
      : { state: "failed", error: message, finishedAt: new Date() },
  });
}
