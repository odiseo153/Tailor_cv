import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { forgetUser, withAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/utils";

const DeleteSchema = z.object({ password: z.string().min(1).max(200) });

/**
 * Deletes the account and, by cascade, everything linked to it: profile, CVs, templates,
 * saved offers and tasks. Asks for the password again.
 */
export const DELETE = withAuth(
  async (request: Request, _context: unknown, userId: string) => {
    const parsed = DeleteSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Password required" }, { status: 400 });
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { password: true } });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
    if (!(await bcrypt.compare(parsed.data.password, user.password))) {
      return NextResponse.json({ error: "The password is not correct" }, { status: 403 });
    }
    await prisma.user.delete({ where: { id: userId } });
    forgetUser(userId);
    return NextResponse.json({ deleted: true });
  },
  { limit: "file" },
);
