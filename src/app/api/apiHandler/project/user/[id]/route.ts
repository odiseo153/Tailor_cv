import { NextResponse } from "next/server";
import { prisma } from "@/lib/utils";
import { unauthorized, withAuth } from "@/lib/api-auth";

export const GET = withAuth(async (_request: Request, { params }: { params: Promise<{ id: string }> }, userId: string) => {
  if ((await params).id !== userId) return unauthorized();

  const projects = await prisma.project.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
  return NextResponse.json({ success: true, projects });
});
