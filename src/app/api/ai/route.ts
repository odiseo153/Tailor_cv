import { withOptionalAuth } from "@/lib/api-auth";
import { NextRequest, NextResponse } from "next/server";
import { validateGeneratedCvHtml } from "@/lib/cv-html-validation";
import { validateJobOfferAnalysis } from "@/lib/cv-job-analysis-validation";
import { AICreditsError, creditsErrorBody } from "@/lib/ai-credits";
import { completeChat, parseJsonReply, type ChatMessage } from "@/lib/ai/complete";
import { detectInjection } from "@/lib/untrusted";

export const maxDuration = 60;

export const POST = withOptionalAuth(async (request: NextRequest) => {
  try {
    const { messages, provider, modelId } = await request.json();
    if (
      !Array.isArray(messages) ||
      messages.length === 0 ||
      messages.some(
        (message) =>
          !message ||
          !["system", "user", "assistant"].includes(message.role) ||
          typeof message.content !== "string",
      )
    ) {
      return NextResponse.json({ error: "Valid messages are required" }, { status: 400 });
    }
    const chat = messages as ChatMessage[];

    const flags = detectInjection(
      chat.map((message) => message.content.match(/<untrusted_posting>[\s\S]*?<\/untrusted_posting>/g)?.join("\n") ?? "").join("\n"),
    );
    if (flags.length) console.warn(`[ai] possible prompt injection in the job offer: ${flags.join(", ")}`);

    const systemText = chat.filter((message) => message.role === "system").map((message) => message.content).join("\n");
    const isCvRequest = /resume strategist/i.test(systemText);
    const isJobAnalysisRequest = /job offer analysis/i.test(systemText);

    const { content, provider: used } = await completeChat(chat, {
      provider,
      modelId,
      validate: (text) => {
        if (isCvRequest) return validateGeneratedCvHtml(text);
        if (isJobAnalysisRequest) {
          try {
            validateJobOfferAnalysis(parseJsonReply(text));
          } catch {
            throw new Error("invalid job-analysis JSON response");
          }
        }
        return text;
      },
    });
    return NextResponse.json({ content, provider: used });
  } catch (error) {
    // No credits: tell the user instead of silently falling back to another provider.
    if (error instanceof AICreditsError) {
      return NextResponse.json(creditsErrorBody(error.provider), { status: 402 });
    }
    const message = error instanceof Error ? error.message : String(error);
    console.error("AI API error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}, { limit: "ai", guestLimit: "ai" });
