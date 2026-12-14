import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/utils";
import { allowRequest, LIMITS, tooManyRequests } from "@/lib/rate-limit";

/** The signed-in user's id, taken from the session (never from the request body or URL). */
export async function getSessionUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  return session?.user?.id ?? null;
}

export const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 });
export const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

type OwnedModel = "workExperience" | "education" | "skill" | "socialLink" | "cvPreferences";

type RouteHandler<R extends Request, C> = (request: R, context: C, userId: string) => Response | Promise<Response>;

/**
 * Wraps a route handler so it runs only for a signed-in user, and receives that user's id.
 * The middleware already rejects anonymous /api calls; this is the check next to the data.
 * `limit` adds the per-user rate limit of that kind (see LIMITS).
 */
export function withAuth<R extends Request = Request, C = unknown>(
  handler: RouteHandler<R, C>,
  options: { limit?: keyof typeof LIMITS } = {},
) {
  return async (request: R, context: C): Promise<Response> => {
    const userId = await getSessionUserId();
    if (!userId) return unauthorized();
    if (options.limit) {
      const { limit, windowMs } = LIMITS[options.limit];
      if (!allowRequest(`${options.limit}:${userId}`, limit, windowMs)) return tooManyRequests();
    }
    return handler(request, context, userId);
  };
}

/** True when the record exists and belongs to the user. */
export async function ownsRecord(model: OwnedModel, id: string, userId: string): Promise<boolean> {
  const delegate = prisma[model] as unknown as {
    findFirst(args: { where: { id: string; userId: string }; select: { id: true } }): Promise<unknown>;
  };
  return Boolean(await delegate.findFirst({ where: { id, userId }, select: { id: true } }));
}
