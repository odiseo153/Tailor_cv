import { describe, expect, it } from "vitest";
import { allowRequest } from "./rate-limit";

describe("allowRequest", () => {
  it("allows up to the limit per window, then blocks until the window resets", () => {
    const key = `test:${Math.random()}`;
    expect([1, 2, 3].map(() => allowRequest(key, 2, 1000, 0))).toEqual([true, true, false]);
    expect(allowRequest(key, 2, 1000, 999)).toBe(false);
    expect(allowRequest(key, 2, 1000, 1000)).toBe(true);
  });

  it("counts each key separately", () => {
    expect(allowRequest(`a:${Math.random()}`, 1, 1000, 0)).toBe(true);
    expect(allowRequest(`b:${Math.random()}`, 1, 1000, 0)).toBe(true);
  });
});
