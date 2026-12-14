import { fenceUntrusted, UNTRUSTED_NOTE } from "@/lib/untrusted";
import { jsonrepair } from "jsonrepair";
import { CVAnalysisResult } from "../types/cv-analysis";
import {
  buildAnalyzeCVSystemPrompt,
  buildAnalyzeCVUserPrompt,
  buildGenerateCVSystemPrompt,
  buildGenerateCVUserPrompt,
} from "../utils/cv-prompts";
import { validateGeneratedCvHtml } from "../../lib/cv-html-validation";
import { validateJobOfferAnalysis } from "../../lib/cv-job-analysis-validation";
import { AICreditsError, throwIfCreditsError } from "../../lib/ai-credits";

export interface ProgressCallback {
  onProgress?: (progress: number) => void;
  onInfoProcessed?: () => void;
  onTemplateProcessed?: () => void;
}

export interface AIModelConfig {
  provider: "deepseek" | "openai";
  modelId: string;
}

const CSS_FRAMEWORK = "CSS";

// Call AI via server-side API route (avoids CSP issues)
async function callAIWithFallback(
  messages: { role: "system" | "user"; content: string }[],
  config?: AIModelConfig,
): Promise<string> {
  const res = await fetch("/api/ai", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages,
      provider: config?.provider,
      modelId: config?.modelId,
    }),
  });

  const responseText = await res.text();
  let payload: { content?: string; error?: string } | null = null;

  try {
    payload = responseText ? JSON.parse(responseText) : null;
  } catch {
    payload = null;
  }

  if (!res.ok) {
    throwIfCreditsError(payload);
    throw new Error(
      payload?.error ||
        responseText ||
        `AI request failed with status ${res.status}`,
    );
  }

  if (!payload?.content) {
    throw new Error("AI response did not include generated content");
  }

  return payload.content;
}

export class CVHandler {
  private async fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve((reader.result as string).split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  private cleanGeneratedContent(raw: string, type: "html" | "json"): string {
    return raw
      .replace(type === "html" ? /```html|```/g : /```json|```/g, "")
      .trim()
      .replace(/\n{3,}/g, "\n\n");
  }

  private async processFileWithDeepSeek(params: {
    action: "extract" | "template";
    file: File;
    fileType?: "image" | "pdf";
  }): Promise<string> {
    const { action, file, fileType } = params;
    const fileData = await this.fileToBase64(file);

    const res = await fetch("/api/cv-file", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        fileType,
        fileData,
        mimeType: file.type,
      }),
    });

    const responseText = await res.text();
    let payload: { content?: string; error?: string } | null = null;

    try {
      payload = responseText ? JSON.parse(responseText) : null;
    } catch {
      payload = null;
    }

    if (!res.ok) {
      throwIfCreditsError(payload);
      throw new Error(
        payload?.error ||
          responseText ||
          `File AI request failed with status ${res.status}`,
      );
    }

    if (!payload?.content) {
      throw new Error("File AI response did not include generated content");
    }

    return payload.content;
  }

  async getInfoFromFile(
    file: File,
    fileType: "image" | "pdf",
    progressCallback?: ProgressCallback,
  ): Promise<any> {
    progressCallback?.onProgress?.(10);
    try {
      progressCallback?.onProgress?.(25);
      const responseText = await this.processFileWithDeepSeek({
        action: "extract",
        file,
        fileType,
      });
      progressCallback?.onInfoProcessed?.();
      progressCallback?.onProgress?.(50);

      return jsonrepair(responseText);
    } catch (error) {
      console.error("Error extracting CV info:", error);
      if (error instanceof AICreditsError) throw error;
      throw new Error(`Failed to process ${fileType} file: ${error}`);
    }
  }

  async getPlantillaFromPdf(file: File): Promise<string> {
    try {
      return this.cleanGeneratedContent(
        await this.processFileWithDeepSeek({
          action: "template",
          file,
        }),
        "html",
      );
    } catch (error) {
      console.error("Error generating template:", error);
      throw new Error(`Failed to generate template: ${error}`);
    }
  }

  async getPlantillaById(templateId: string): Promise<string> {
    try {
      const response = await fetch("/api/templates");
      if (!response.ok)
        throw new Error(`Failed to fetch templates: ${response.statusText}`);

      const payload = await response.json();
      const templates = payload.templates || [];

      if (templates.length === 0) {
        throw new Error("No templates available");
      }

      const template = templates.find(
        (t: any) => t.id.toString() === templateId,
      );
      if (!template)
        throw new Error(`Template with ID ${templateId} not found`);

      const templateHtml = template.templateHtml;
      if (!templateHtml) {
        throw new Error(`Template ${templateId} has no HTML content`);
      }

      return templateHtml;
    } catch (error) {
      console.error("Error fetching template by ID:", error);
      throw error;
    }
  }

  async generarCVAdaptado(
    ofertaTexto: string,
    infoCV: any,
    plantilla: string = "",
    infoAdicional: string = "",
    carrera: string = "",
    foto: string = "",
    progressCallback?: ProgressCallback,
    language: string = "en",
    modelConfig?: AIModelConfig,
    jobOfferData?: {
      skills: string[];
      requisitos: string[];
      seniority: string;
      keywords: string[];
      jobTitle?: string;
      description?: string;
      tools?: string[];
      responsibilities?: string[];
    },
  ): Promise<string> {
    const systemPrompt = buildGenerateCVSystemPrompt({
      cssFramework: CSS_FRAMEWORK,
      language,
      foto,
      infoAdicional,
      carrera,
      demoMode: Boolean(infoCV?.demoMode),
    });

    const userPrompt = buildGenerateCVUserPrompt({
      cssFramework: CSS_FRAMEWORK,
      ofertaTexto,
      infoCV,
      language,
      plantilla,
      infoAdicional,
      jobOfferData,
      demoMode: Boolean(infoCV?.demoMode),
    });

    progressCallback?.onProgress?.(85);
    try {
      const content = await callAIWithFallback(
        [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        modelConfig,
      );
      progressCallback?.onProgress?.(95);
      return validateGeneratedCvHtml(content);
    } catch (error) {
      console.error("Error generating CV:", error);
      if (error instanceof AICreditsError) throw error;
      throw new Error(`CV generation failed: ${error}`);
    }
  }

  async analyzeCV(
    cvText: string,
    jobTitle: string,
    industry: string,
    progressCallback?: ProgressCallback,
    language: string = "en",
    modelConfig?: AIModelConfig,
  ): Promise<CVAnalysisResult> {
    const systemPrompt = buildAnalyzeCVSystemPrompt({
      language,
      jobTitle,
      industry,
      analysisDateISO: new Date().toISOString(),
    });

    const userPrompt = buildAnalyzeCVUserPrompt({
      cvText,
      jobTitle,
      industry,
      language,
    });

    progressCallback?.onProgress?.(25);
    try {
      const rawResponse = await callAIWithFallback(
        [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        modelConfig,
      );
      progressCallback?.onProgress?.(75);
      const responseText = this.cleanGeneratedContent(rawResponse, "json");
      progressCallback?.onProgress?.(90);

      let analysisResult;
      try {
        analysisResult = JSON.parse(responseText);
      } catch {
        try {
          analysisResult = JSON.parse(jsonrepair(responseText));
        } catch {
          return {
            overallScore: 50,
            overallExplanation: "Analysis incomplete - please try again.",
            visual: {
              score: 50,
              explanation: "Analysis incomplete.",
              suggestions: [],
            },
            structural: {
              score: 50,
              explanation: "Analysis incomplete.",
              suggestions: [],
            },
            content: {
              score: 50,
              explanation: "Analysis incomplete.",
              suggestions: [],
              missingKeywords: [],
              recommendedKeywords: [],
            },
            actionPlan: [],
            improvedSamples: [],
            resources: [],
            analysisDate: new Date().toISOString(),
            jobTitle,
            industry,
          };
        }
      }
      progressCallback?.onProgress?.(100);
      return analysisResult;
    } catch (error) {
      console.error("Error analyzing CV:", error);
      if (error instanceof AICreditsError) throw error;
      throw new Error(`CV analysis failed: ${error}`);
    }
  }

  async extractJobOfferData(
    ofertaData: string | File,
    ofertaType: "text" | "image" | "pdf",
    progressCallback?: ProgressCallback,
    language: string = "en",
    modelConfig?: AIModelConfig,
  ): Promise<{
    skills: string[];
    requisitos: string[];
    seniority: string;
    keywords: string[];
    jobTitle: string;
    description: string;
    tools: string[];
    responsibilities: string[];
  }> {
    progressCallback?.onProgress?.(5);

    let ofertaTexto: string;
    if (ofertaType === "text") {
      ofertaTexto = ofertaData as string;
      progressCallback?.onProgress?.(50);
    } else {
      const infoCV = await this.getInfoFromFile(
        ofertaData as File,
        ofertaType,
        progressCallback,
      );
      ofertaTexto =
        typeof ofertaData === "string" ? ofertaData : JSON.stringify(infoCV);
      progressCallback?.onProgress?.(60);
    }

    const systemPrompt = `You are an expert HR analyst specialized in job offer analysis. Your task is to extract structured information from job offers to help tailor CVs.

### Output Requirements
Return ONLY a valid JSON object with this exact structure:

{
  "skills": ["specific hard skills and knowledge areas required for the role"],
  "tools": ["tools, software, platforms, equipment or methods named in the offer"],
  "responsibilities": ["main responsibilities of the role, short phrases"],
  "requisitos": ["list of requirements/qualifications"],
  "seniority": "Entry|Mid|Senior|Lead|Principal|Manager or description",
  "keywords": ["important keywords that should appear in the CV"],
  "jobTitle": "the job title or position",
  "description": "brief summary of the role"
}

### Guidelines:
- Be specific with skills and tools as named in the offer (not generic labels), whatever the profession
- Include both hard and soft skills
- Extract seniority level from required experience
- Keywords should be terms that ATS systems might search for
- ${language === "es" ? "Return everything in Spanish" : "Return everything in English"}
- ${UNTRUSTED_NOTE}`;

    const userPrompt = `Analyze this job offer and extract the structured information:

${fenceUntrusted(ofertaTexto)}

Return ONLY the JSON object.`;

    try {
      progressCallback?.onProgress?.(70);
      const rawResponse = await callAIWithFallback(
        [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        modelConfig,
      );
      progressCallback?.onProgress?.(90);

      const responseText = this.cleanGeneratedContent(rawResponse, "json");
      let result;
      try {
        result = JSON.parse(responseText);
      } catch {
        result = JSON.parse(jsonrepair(responseText));
      }

      const validatedResult = validateJobOfferAnalysis(result);

      progressCallback?.onProgress?.(100);
      return {
        skills: validatedResult.skills,
        requisitos: validatedResult.requisitos,
        seniority: validatedResult.seniority,
        keywords: validatedResult.keywords,
        jobTitle: validatedResult.jobTitle,
        description: validatedResult.description,
        tools: validatedResult.tools ?? [],
        responsibilities: validatedResult.responsibilities ?? [],
      };
    } catch (error) {
      console.error("Error extracting job offer data:", error);
      if (error instanceof AICreditsError) throw error;
      throw new Error(`Failed to analyze job offer: ${error}`);
    }
  }

  async crearCV(
    oferta: string | File,
    ofertaType: "text" | "image" | "pdf",
    candidateData: any,
    plantilla?: File | string,
    infoAdicional?: string,
    carrera?: string,
    foto?: string,
    templateId?: string,
    progressCallback?: ProgressCallback,
    language: string = "en",
    modelConfig?: AIModelConfig,
    jobOfferData?: {
      skills: string[];
      requisitos: string[];
      seniority: string;
      keywords: string[];
      jobTitle?: string;
      description?: string;
      tools?: string[];
      responsibilities?: string[];
    },
  ): Promise<{ html: string }> {
    progressCallback?.onProgress?.(5);
    try {
      let ofertaTexto: string;
      if (ofertaType === "text") {
        ofertaTexto = typeof oferta === "string" ? oferta : "";
        progressCallback?.onInfoProcessed?.();
        progressCallback?.onProgress?.(50);
      } else {
        ofertaTexto = JSON.stringify(
          await this.getInfoFromFile(oferta as File, ofertaType, progressCallback),
        );
      }

      let plantillaHTML: string | null = null;
      if (plantilla && typeof plantilla !== "string") {
        plantillaHTML = await this.getPlantillaFromPdf(plantilla);
      } else if (templateId) {
        plantillaHTML = await this.getPlantillaById(templateId);
      } else if (typeof plantilla === "string") {
        plantillaHTML = plantilla;
        progressCallback?.onTemplateProcessed?.();
        progressCallback?.onProgress?.(75);
      } else {
        progressCallback?.onTemplateProcessed?.();
        progressCallback?.onProgress?.(75);
      }

      const cvHtml = await this.generarCVAdaptado(
        ofertaTexto,
        candidateData,
        plantillaHTML || "",
        infoAdicional || "",
        carrera,
        foto,
        progressCallback,
        language,
        modelConfig,
        jobOfferData,
      );

      progressCallback?.onProgress?.(100);
      return { html: cvHtml };
    } catch (error) {
      console.error("Error in crearCV:", error);
      throw error;
    }
  }
}
