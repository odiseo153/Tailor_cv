import { describe, expect, it } from "vitest";
import { allowedStatuses, canSetStatus } from "./status";

describe("posting status", () => {
  it("only allows pending or discarded before applying", () => {
    expect(allowedStatuses(null)).toEqual(["new", "discarded"]);
    expect(canSetStatus("applied", null)).toBe(false);
    expect(canSetStatus("interview", null)).toBe(false);
    expect(canSetStatus("discarded", null)).toBe(true);
  });

  it("allows the application stages once applied, but not going back to pending", () => {
    const appliedAt = "2026-12-15T10:00:00.000Z";
    expect(canSetStatus("interview", appliedAt)).toBe(true);
    expect(canSetStatus("rejected", appliedAt)).toBe(true);
    expect(canSetStatus("new", appliedAt)).toBe(false);
  });
});
