export async function register() {
  // The job-pipeline worker runs in the Node.js server only; PIPELINE_WORKER=off disables it.
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.PIPELINE_WORKER !== "off") {
    const { startPipelineWorker } = await import("@/lib/pipeline/worker");
    startPipelineWorker();
  }
}
