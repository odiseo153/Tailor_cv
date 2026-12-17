import { withOptionalAuth } from "@/lib/api-auth";
import { NextRequest, NextResponse } from "next/server";
import { OpenAI } from "openai";
import { creditsErrorBody, isOutOfCreditsError } from "@/lib/ai-credits";
import { cleanOfferText, imageOfferText, MIN_OFFER_CHARS, OFFER_IMAGE_TYPES, pdfOfferText } from "@/lib/offer-file";

export const maxDuration = 60;

const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY ?? "";
const DEEPSEEK_MODEL = process.env.DEEPSEEK_VISION_MODEL ?? "deepseek-flash";
const DEEPSEEK_BASE_URL = "https://api.deepseek.com";
/** Decoded file size limit. */
const MAX_FILE_BYTES = 8 * 1024 * 1024;

const TRANSCRIBE_PROMPT = `Transcribe all the text of this job offer exactly as written, in its original language.
Keep the headings and bullet points as plain lines. Do not summarise, translate, comment or add anything.
If the image does not contain a job offer, return an empty string.`;

/** Last resort for an image OCR could not read: a vision model only transcribes it. */
async function transcribeWithVision(mimeType: string, base64: string): Promise<string> {
  if (!DEEPSEEK_API_KEY) return "";
  const deepseek = new OpenAI({ apiKey: DEEPSEEK_API_KEY, baseURL: DEEPSEEK_BASE_URL });
  const completion = await deepseek.chat.completions.create({
    model: DEEPSEEK_MODEL,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: TRANSCRIBE_PROMPT },
          { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64}` } },
        ],
      },
    ],
  });
  const content = completion.choices[0]?.message?.content;
  return cleanOfferText(typeof content === "string" ? content : "");
}

/**
 * The text of a job offer uploaded as a PDF or an image, so it goes through the same analysis
 * as a pasted offer. PDF: its text layer. Image: OCR, and a vision model only if OCR reads nothing.
 */
export const POST = withOptionalAuth(
  async (request: NextRequest) => {
    const body = await request.json().catch(() => null);
    const { action, fileType, fileData, mimeType } = body ?? {};

    if (action !== "offer-text") {
      return NextResponse.json({ error: "Invalid action." }, { status: 400 });
    }
    if (!fileData || typeof fileData !== "string") {
      return NextResponse.json({ error: "Missing fileData." }, { status: 400 });
    }
    const data = Buffer.from(fileData, "base64");
    if (!data.length || data.length > MAX_FILE_BYTES) {
      return NextResponse.json({ error: "The file is empty or larger than 8 MB." }, { status: 413 });
    }

    try {
      let text = "";
      let method: "pdf" | "ocr" | "vision";
      if (fileType === "pdf") {
        if (mimeType !== "application/pdf") return NextResponse.json({ error: "Not a PDF file." }, { status: 415 });
        method = "pdf";
        text = await pdfOfferText(data);
      } else if (fileType === "image") {
        if (typeof mimeType !== "string" || !OFFER_IMAGE_TYPES.has(mimeType)) {
          return NextResponse.json({ error: "Unsupported image format." }, { status: 415 });
        }
        method = "ocr";
        text = await imageOfferText(data);
        if (text.length < MIN_OFFER_CHARS) {
          method = "vision";
          text = (await transcribeWithVision(mimeType, fileData).catch(() => "")) || text;
        }
      } else {
        return NextResponse.json({ error: "fileType must be pdf or image." }, { status: 400 });
      }

      if (text.length < MIN_OFFER_CHARS) {
        return NextResponse.json(
          { error: "Could not read the offer from this file. Paste its text instead." },
          { status: 422 },
        );
      }
      return NextResponse.json({ text, method });
    } catch (error) {
      if (isOutOfCreditsError(error)) {
        return NextResponse.json(creditsErrorBody("deepseek"), { status: 402 });
      }
      if (error instanceof Error && error.name === "InvalidPDFException") {
        return NextResponse.json({ error: "The file is not a valid PDF." }, { status: 422 });
      }
      console.error("Offer file extraction error:", error);
      return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
    }
  },
  { limit: "file", guestLimit: "file" },
);
