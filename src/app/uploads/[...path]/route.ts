import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";

// `next start` only serves files that were in /public at build time, so images
// uploaded at runtime (Docker volumes) are served from here. Files that existed
// at build time are still served directly from /public and never reach this route.
const RUNTIME_FOLDERS = new Set(["profile", "projects", "education"]);
const CONTENT_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
};
const UPLOADS_ROOT = path.join(process.cwd(), "public", "uploads");

export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const segments = (await params).path;
  const filePath = path.resolve(UPLOADS_ROOT, ...segments);
  const contentType = CONTENT_TYPES[path.extname(filePath).toLowerCase()];

  if (!RUNTIME_FOLDERS.has(segments[0]) || !contentType || !filePath.startsWith(UPLOADS_ROOT + path.sep)) {
    return new NextResponse("Not found", { status: 404 });
  }

  try {
    const file = await fs.promises.readFile(filePath);
    return new NextResponse(new Uint8Array(file), {
      headers: {
        "Content-Type": contentType,
        // File names are random UUIDs, so a file never changes.
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
