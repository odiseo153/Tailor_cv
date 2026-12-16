import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/utils";

/** Everything the app stores about the user, as one JSON download (the password hash excluded). */
export const GET = withAuth(
  async (_request: Request, _context: unknown, userId: string) => {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        workExperience: true,
        projects: true,
        skills: true,
        education: true,
        socialLinks: true,
        cvPreferences: true,
        cvHistories: { orderBy: { createdAt: "desc" } },
        cvTemplates: true,
        favoriteTemplates: true,
        jobPostings: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
    const { password: _password, ...data } = user;
    const day = new Date().toISOString().slice(0, 10);
    return new NextResponse(JSON.stringify({ exportedAt: new Date().toISOString(), user: data }, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="tailorcv-data-${day}.json"`,
        "Cache-Control": "no-store",
      },
    });
  },
  { limit: "file" },
);
