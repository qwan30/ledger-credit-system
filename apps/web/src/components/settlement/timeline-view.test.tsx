import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TimelineView } from "./timeline-view";
import type { Timeline } from "@/lib/settlement/contract";

describe("Ops settlement timeline", () => {
  it.each([
    { currency: "USD", minor: "101", display: "1,01 USD" },
    { currency: "USD", minor: "-1", display: "-0,01 USD" },
    { currency: "VND", minor: "9007199254740993", display: "9.007.199.254.740.993 VND" },
    { currency: "ZZZ", minor: "101", display: "101 ZZZ (đơn vị nhỏ nhất)" },
  ])("shows $minor minor units of $currency as $display", ({ currency, minor, display }) => {
    render(<TimelineView evidence={{
      intents: [{
        id: "intent-id", kind: "TRANSFER", reference: "reference", provider: "synthetic",
        status: "PENDING_EXTERNAL", amountMinor: minor, currency, createdAt: "2026-12-11T01:00:00Z",
        hasAcknowledgement: false, nextAction: "AWAIT_FIRST_SEND", dispatch: null, journals: [], providerEvents: [],
      }],
      rows: [], decisions: [], timeline: [], evidenceLimit: 50,
    }} />);

    expect(screen.getByText(display)).toBeVisible();
  });

  it("separates a definite first send from a send with uncertain receipt", () => {
    const pending = {
      kind: "TRANSFER", status: "PENDING_EXTERNAL", currency: "VND",
      amountMinor: "100000", provider: "synthetic", hasAcknowledgement: false,
      createdAt: "2026-12-11T01:00:00Z", journals: [], providerEvents: [],
    };
    const baseDispatch = { nextActionAt: "2026-12-11T01:05:00Z", leaseExpiresAt: null, lastError: null };
    const evidence: Timeline = {
      intents: [
        {
          ...pending, id: "ready-id", reference: "ready-reference", nextAction: "AWAIT_FIRST_SEND",
          dispatch: { ...baseDispatch, status: "READY" },
        },
        {
          ...pending, id: "uncertain-id", reference: "uncertain-reference", nextAction: "VERIFY_PROVIDER_RECEIPT",
          dispatch: { ...baseDispatch, status: "UNKNOWN" },
        },
      ],
      rows: [], decisions: [], timeline: [], evidenceLimit: 50,
    };

    render(<TimelineView evidence={evidence} />);

    const [ready, uncertain] = screen.getAllByRole("article");
    expect(within(ready).getByText("Chờ gửi lần đầu")).toBeVisible();
    expect(within(uncertain).getByText("Xác minh đối tác đã nhận lệnh")).toBeVisible();
    expect(within(uncertain).getByText(/trước khi đề xuất chạy lại/)).toBeVisible();
  });
});
