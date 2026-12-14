import { withAuth } from "@/lib/api-auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/utils";
import { parseProject, prismaErrorResponse } from "./shared";

export const POST = withAuth(async (request: Request, _context: unknown, userId: string) => {
  const { data, error } = parseProject(await request.json(), userId);
  if (!data) return NextResponse.json({ error }, { status: 400 });

  try {
    const project = await prisma.project.create({ data: { ...data, userId } });
    return NextResponse.json({ resultado: { success: true, data: project } });
  } catch (e) {
    return prismaErrorResponse(e);
  }
});
