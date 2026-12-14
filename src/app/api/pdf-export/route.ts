import { withAuth } from "@/lib/api-auth";
import { NextRequest, NextResponse } from "next/server";

import { renderPdfWithExternalBrowser } from "@/lib/puppeteer-pdf/server";
import { validateGeneratedCvHtml } from "@/lib/cv-html-validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = withAuth(async (request: NextRequest, _context: unknown, sessionUserId: string) => {
  try {
    const body = await request.json();
    const html = typeof body?.html === "string" ? body.html.trim() : "";
    if (!html) {
      return NextResponse.json({ error: "HTML is required" }, { status: 400 });
    }

    let printableHtml: string;
    try {
      printableHtml = validateGeneratedCvHtml(html);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invalid CV HTML";
      return NextResponse.json({ error: message }, { status: 400 });
    }

    const pdfBuffer = await renderPdfWithExternalBrowser(printableHtml);

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="cv_generated.pdf"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "PDF export failed";
    console.error("PDF export error:", message);

    return NextResponse.json({ error: message }, { status: 500 });
  }
}, { limit: "file" });
