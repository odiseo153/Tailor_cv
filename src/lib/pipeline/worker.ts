import "server-only";

import { AICreditsError } from "@/lib/ai-credits";
import { PermanentError } from "./candidate";
import { HANDLERS } from "./handlers";
import { claimNext, markDone, markFailed } from "./tasks";

const POLL_MS = 3000;

/**
 * Runs queued pipeline tasks inside the Next.js server (started from src/instrumentation.ts).
 * Several tasks run at once (PIPELINE_CONCURRENCY, default 2); the database decides who gets
 * which task, so more server instances can share the queue.
 */
export function startPipelineWorker() {
  const globalState = globalThis as unknown as { __pipelineWorker?: boolean };
  if (globalState.__pipelineWorker) return; // dev hot reload
  globalState.__pipelineWorker = true;

  const concurrency = Math.max(1, Number.parseInt(process.env.PIPELINE_CONCURRENCY ?? "2", 10) || 2);
  let running = 0;

  const tick = async () => {
    while (running < concurrency) {
      let task;
      try {
        task = await claimNext();
      } catch (error) {
        console.error("[pipeline] cannot read the task queue:", error instanceof Error ? error.message : error);
        return;
      }
      if (!task) return;
      running++;
      void (async () => {
        const handler = HANDLERS[task.kind];
        try {
          if (!handler) throw new PermanentError(`Unknown task kind: ${task.kind}`);
          await handler(task);
          await markDone(task.id);
        } catch (error) {
          const permanent = error instanceof PermanentError || error instanceof AICreditsError;
          console.warn(`[pipeline] ${task.kind} ${task.id} failed (attempt ${task.attempts}):`, error instanceof Error ? error.message : error);
          await markFailed(task.id, task.attempts, error, permanent).catch(() => undefined);
        } finally {
          running--;
        }
      })();
    }
  };

  setInterval(() => void tick(), POLL_MS);
  console.log(`[pipeline] worker started (concurrency ${concurrency})`);
}
