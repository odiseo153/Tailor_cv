import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api-auth";
import { completeChat, parseJsonReply, pipelineModel } from "@/lib/ai/complete";
import { loadCandidate } from "@/lib/pipeline/candidate";
import { firstIssue } from "@/lib/pipeline/schemas";
import { buildLearningPlanMessages, parseLearningPlan, type LearningPlan } from "@/lib/pipeline/prompts";

const PlanSchema = z.object({
  gaps: z
    .array(z.object({ term: z.string().trim().min(1).max(80), offers: z.number().int().min(0).max(10_000) }))
    .min(1)
    .max(5),
  language: z.enum(["es", "en", "fr", "zh"]).optional().default("en"),
});

/** A short learning plan for the top gaps (one AI call, on demand). */
export const POST = withAuth(
  async (request: Request, _context: unknown, userId: string) => {
    const parsed = PlanSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
    let profile;
    try {
      ({ profile } = await loadCandidate(userId));
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "Profile unavailable" }, { status: 422 });
    }
    let plan: LearningPlan | null = null;
    try {
      await completeChat(buildLearningPlanMessages(parsed.data.gaps, profile, parsed.data.language), {
        ...pipelineModel("insights"),
        maxTokens: 4000,
        validate: (content) => {
          plan = parseLearningPlan(parseJsonReply(content));
          return content;
        },
      });
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "The plan could not be written" }, { status: 502 });
    }
    return NextResponse.json({ plan });
  },
  { limit: "ai" },
);
