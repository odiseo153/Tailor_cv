import { NextResponse } from "next/server";

// In-memory fixed-window limiter. Enough for one app process (the VPS deployment);
// counts reset when the process restarts.
const windows = new Map<string, { start: number; count: number }>();

/** True when `key` may make another request within `limit` per `windowMs`. */
export function allowRequest(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const current = windows.get(key);
  if (!current || now - current.start >= windowMs) {
    windows.set(key, { start: now, count: 1 });
    return true;
  }
  if (current.count >= limit) return false;
  current.count += 1;
  return true;
}

export const tooManyRequests = () =>
  NextResponse.json({ error: "Too many requests, try again later." }, { status: 429 });

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Per-user limits for the routes that spend money or send mail. */
export const LIMITS = {
  ai: { limit: 60, windowMs: MINUTE },
  file: { limit: 20, windowMs: MINUTE },
  email: { limit: 20, windowMs: DAY },
} as const;

const HOUR = 60 * MINUTE;

/** Per-IP limits for guests trying the CV generator and the job search without an account. */
export const GUEST_LIMITS = {
  ai: { limit: 15, windowMs: HOUR },
  file: { limit: 5, windowMs: HOUR },
  search: { limit: 60, windowMs: HOUR },
  models: { limit: 30, windowMs: HOUR },
} as const;
