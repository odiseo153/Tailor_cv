import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ current: null as { user: { id: string } } | null }));

vi.mock("next-auth", () => ({ getServerSession: async () => session.current }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/utils", () => ({
  prisma: { user: { findUnique: async ({ where }: { where: { id: string } }) => ({ id: where.id }) } },
}));

import { clientIp, withOptionalAuth } from "./api-auth";
import { GUEST_LIMITS } from "./rate-limit";

const requestFrom = (ip: string) => new Request("http://test/api", { headers: { "x-forwarded-for": `${ip}, 10.0.0.1` } });

describe("withOptionalAuth", () => {
  beforeEach(() => {
    session.current = null;
  });

  it("lets a guest through with a null user id", async () => {
    const handler = withOptionalAuth(async (_r, _c, userId) => Response.json({ userId }), { guestLimit: "ai" });
    const response = await handler(requestFrom(`guest-${Math.random()}`), undefined);
    expect(await response.json()).toEqual({ userId: null });
  });

  it("limits a guest per IP", async () => {
    const handler = withOptionalAuth(async () => new Response("ok"), { guestLimit: "file" });
    const ip = `limited-${Math.random()}`;
    const statuses = [];
    for (let i = 0; i <= GUEST_LIMITS.file.limit; i += 1) statuses.push((await handler(requestFrom(ip), undefined)).status);
    expect(statuses.slice(0, -1).every((status) => status === 200)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
    expect((await handler(requestFrom(`other-${Math.random()}`), undefined)).status).toBe(200);
  });

  it("passes the signed-in user's id and skips the guest limit", async () => {
    session.current = { user: { id: `user-${Math.random()}` } };
    const handler = withOptionalAuth(async (_r, _c, userId) => Response.json({ userId }), { guestLimit: "file" });
    const ip = `shared-${Math.random()}`;
    for (let i = 0; i < GUEST_LIMITS.file.limit; i += 1) await handler(requestFrom(ip), undefined);
    const response = await handler(requestFrom(ip), undefined);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ userId: session.current.user.id });
  });
});

describe("clientIp", () => {
  it("takes the first forwarded address, then x-real-ip", () => {
    expect(clientIp(requestFrom("1.2.3.4"))).toBe("1.2.3.4");
    expect(clientIp(new Request("http://test", { headers: { "x-real-ip": "5.6.7.8" } }))).toBe("5.6.7.8");
    expect(clientIp(new Request("http://test"))).toBe("unknown");
  });
});
