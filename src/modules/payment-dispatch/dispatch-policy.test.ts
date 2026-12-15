import { describe, expect, it } from "vitest";

import { canRepeatUncertainSubmission } from "./dispatch-policy";

describe("recovering a possibly submitted payment", () => {
  const firstSendAt = new Date("2026-12-11T00:00:00Z");

  it("requires an unexpired provider deduplication guarantee after a negative lookup", () => {
    const now = new Date(firstSendAt.getTime() + 60_000);
    expect(canRepeatUncertainSubmission(firstSendAt, now, 0)).toBe(false);
    expect(canRepeatUncertainSubmission(firstSendAt, now, 60_000)).toBe(false);
    expect(canRepeatUncertainSubmission(firstSendAt, now, 86_400_000)).toBe(true);
  });

  it("does not infer a retry window for historical records or a reversed clock", () => {
    expect(canRepeatUncertainSubmission(null, firstSendAt, 86_400_000)).toBe(false);
    expect(canRepeatUncertainSubmission(firstSendAt, new Date(firstSendAt.getTime() - 1), 86_400_000)).toBe(false);
  });
});
