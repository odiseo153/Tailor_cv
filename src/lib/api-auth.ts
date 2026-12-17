import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/utils";
import { allowRequest, GUEST_LIMITS, LIMITS, tooManyRequests } from "@/lib/rate-limit";

/** Users confirmed to exist, so each request does not query again (id -> expiry). */
const knownUsers = new Map<string, number>();
const KNOWN_USER_MS = 60_000;

/**
 * The signed-in user's id, taken from the session (never from the request body or URL).
 * Null when the session names a user this database does not have: a token signed with the
 * same secret for another database, or a deleted account.
 */
export async function getSessionUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  const id = session?.user?.id;
  if (!id) return null;
  if ((knownUsers.get(id) ?? 0) > Date.now()) return id;
  const exists = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!exists) return null;
  knownUsers.set(id, Date.now() + KNOWN_USER_MS);
  return id;
}

/** Drops a user from the session cache (after deleting the account). */
export function forgetUser(id: string) {
  knownUsers.delete(id);
}

export const unauthorized = () =>
  NextResponse.json({ error: "Your session is not valid. Log out and log in again." }, { status: 401 });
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

/** The caller's IP as the proxy reports it, to rate-limit guests. */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
}

type OptionalRouteHandler<R extends Request, C> = (request: R, context: C, userId: string | null) => Response | Promise<Response>;

/**
 * Like withAuth, but guests get through too (userId is null), limited per IP by `guestLimit`.
 * For the features anyone may try without an account; signed-in users keep `limit` per user.
 */
export function withOptionalAuth<R extends Request = Request, C = unknown>(
  handler: OptionalRouteHandler<R, C>,
  options: { limit?: keyof typeof LIMITS; guestLimit: keyof typeof GUEST_LIMITS },
) {
  return async (request: R, context: C): Promise<Response> => {
    const userId = await getSessionUserId();
    if (userId && options.limit) {
      const { limit, windowMs } = LIMITS[options.limit];
      if (!allowRequest(`${options.limit}:${userId}`, limit, windowMs)) return tooManyRequests();
    }
    if (!userId) {
      const { limit, windowMs } = GUEST_LIMITS[options.guestLimit];
      if (!allowRequest(`guest-${options.guestLimit}:${clientIp(request)}`, limit, windowMs)) return tooManyRequests();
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
