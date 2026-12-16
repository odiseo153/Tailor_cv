import "server-only";

import { OpenAI } from "openai";
import { AICreditsError, isOutOfCreditsError } from "@/lib/ai-credits";

export type ProviderName = "openai" | "deepseek";
export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

const PROVIDERS: Record<ProviderName, { key: string; url: string; defaultModel: string }> = {
  openai: {
    key: process.env.OPENAI_API_KEY ?? "",
    url: "https://api.openai.com/v1",
    defaultModel: process.env.OPENAI_MODEL ?? "gpt-5.5",
  },
  deepseek: {
    key: process.env.DEEPSEEK_API_KEY ?? "",
    url: "https://api.deepseek.com/v1",
    defaultModel: process.env.DEEPSEEK_MODEL ?? "deepseek-v4-pro",
  },
};

export const isProviderName = (value: unknown): value is ProviderName =>
  typeof value === "string" && value in PROVIDERS;

/**
 * Providers to try, in order: the requested one first (with the requested model),
 * then every other configured provider with its default model.
 */
export function providerOrder(provider?: string, modelId?: string) {
  const defaults = (["openai", "deepseek"] as const)
    .filter((name) => Boolean(PROVIDERS[name].key))
    .map((name) => ({ name, model: PROVIDERS[name].defaultModel }));

  if (isProviderName(provider)) {
    const selected = defaults.find((item) => item.name === provider);
    if (selected) {
      return [
        { ...selected, model: modelId || selected.model },
        ...defaults.filter((item) => item.name !== provider),
      ];
    }
  }
  return defaults;
}

/**
 * The model for a job-pipeline step. A cheap one reads offers and scores fit; the
 * strongest one writes the CV and letter. Override with PIPELINE_<STEP>_MODEL="provider:model".
 */
export function pipelineModel(step: "evaluate" | "generate" | "improve" | "review" | "interview" | "insights"): { provider?: ProviderName; modelId?: string } {
  const defaults = {
    evaluate: "deepseek:deepseek-flash",
    generate: "deepseek:deepseek-v4-pro",
    improve: "deepseek:deepseek-v4-pro",
    review: "deepseek:deepseek-flash",
    interview: "deepseek:deepseek-v4-pro",
    insights: "deepseek:deepseek-flash",
  } as const;
  const value = process.env[`PIPELINE_${step.toUpperCase()}_MODEL`]?.trim() || defaults[step];
  const [provider, ...rest] = value.split(":");
  return isProviderName(provider) ? { provider, modelId: rest.join(":") || undefined } : {};
}

export type CompleteOptions = {
  provider?: string;
  modelId?: string;
  maxTokens?: number;
  /** Rejects a response (the next provider is tried) by throwing. */
  validate?: (content: string) => string;
};

/**
 * One chat completion, with fallback across the configured providers.
 * Throws AICreditsError when a provider has no credits (no silent fallback then).
 */
export async function completeChat(
  messages: ChatMessage[],
  options: CompleteOptions = {},
): Promise<{ content: string; provider: ProviderName; model: string }> {
  const providers = providerOrder(options.provider, options.modelId);
  if (providers.length === 0) {
    throw new Error("No AI providers are configured. Add at least one API key in .env.");
  }

  const failures: string[] = [];
  for (const { name, model } of providers) {
    try {
      const client = new OpenAI({ apiKey: PROVIDERS[name].key, baseURL: PROVIDERS[name].url });
      const response = await client.chat.completions.create({
        model,
        messages,
        max_completion_tokens: options.maxTokens ?? 8000,
        ...(name === "deepseek" || !/^gpt-5/i.test(model) ? { temperature: 0.7 } : {}),
        // Reasoning made CV requests take 100s+ and hit timeouts; these tasks don't need it.
        ...(name === "deepseek" ? { thinking: { type: "disabled" } } : {}),
        ...(name === "openai" && /^gpt-5/i.test(model) ? { reasoning_effort: "low" as const } : {}),
      } as OpenAI.Chat.ChatCompletionCreateParamsNonStreaming);

      const content = response.choices?.[0]?.message?.content;
      if (typeof content !== "string" || !content.trim()) {
        failures.push(`${name}: empty response`);
        continue;
      }
      try {
        return { content: options.validate ? options.validate(content) : content, provider: name, model };
      } catch (error) {
        failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
        continue;
      }
    } catch (error) {
      if (isOutOfCreditsError(error)) {
        throw new AICreditsError(name, `${name} has no credits available.`);
      }
      failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
      console.warn(`[${name}] request failed`);
    }
  }
  throw new Error(`All AI providers failed. ${failures.join(" | ")}`);
}

/** Parses a JSON object from a model reply, tolerating ```json fences and text around it. */
export function parseJsonReply<T = unknown>(content: string): T {
  const text = content.replace(/^```(?:json)?\s*|\s*```$/gi, "").trim();
  try {
    return JSON.parse(text) as T;
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(text.slice(start, end + 1)) as T;
    throw new Error("Response is not valid JSON");
  }
}
