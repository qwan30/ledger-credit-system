import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { SoCaiSachExperience } from "@/components/so-cai-sach/so-cai-sach-experience";
import {
  createFallbackMerchantStore,
  handleFallbackMerchantRequest,
} from "@/lib/merchants/fallback-store";

describe("SoCaiSachExperience 3-in-1 cockpit", () => {
  beforeEach(() => {
    document.documentElement.dataset.theme = "light";
    handleFallbackMerchantRequest("POST", ["reset-demo"]);

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        const prefix = "/api/merchants/";
        const idx = url.indexOf(prefix);
        const slug = url
          .slice(idx + prefix.length)
          .split("/")
          .filter(Boolean);
        const method = (init?.method ?? "GET").toUpperCase();
        const body = typeof init?.body === "string" ? init.body : undefined;
        const result = handleFallbackMerchantRequest(method, slug, body);

        return new Response(
          JSON.stringify({ ...result.body, source: "fallback" }),
          {
            status: result.status,
            headers: { "content-type": "application/json" },
          },
        );
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders Merchant Cockpit, Decree 141/2026 Tax Radar, Swipe Queue, Credit Passport, Simulator Dock, and Theme Toggle", () => {
    const store = createFallbackMerchantStore();
    render(
      <SoCaiSachExperience
        initialSource="fallback"
        initialState={store.getDemoState()}
      />,
    );

    expect(screen.getByText("Phở Gia Truyền Bà Tư")).toBeInTheDocument();
    expect(screen.getByText(/8129405812-001/)).toBeInTheDocument();
    expect(
      screen.getByText(/Tiền nằm 100% tại tài khoản gốc của bạn/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Local Sandbox Engine")).toBeInTheDocument();

    expect(screen.getByText("Thực bỏ túi")).toBeInTheDocument();
    expect(
      screen.getByText(/Quỹ Thuế an toàn \(Sinh lời 3\.5%\/năm\)/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Vốn xoay vòng")).toBeInTheDocument();
    expect(
      screen.getByText(/Cá nhân \(Ẩn 100% khỏi Ngân hàng\)/i),
    ).toBeInTheDocument();

    expect(screen.getAllByText(/985\.000\.000 ₫/).length).toBeGreaterThan(0);
    expect(
      screen.getByText(/Đã ẩn 14 giao dịch chi tiêu cá nhân của chủ hộ/i),
    ).toBeInTheDocument();
    expect(screen.getByText("VPBank SME")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: /Khách quét VietQR: 2 tô phở/i,
      }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /Chuyển sang giao diện tối/i }),
    );
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("triggers Ting-ting! banner on VietQR scan and activates Decree 141/2026 savings on crossing 1B VND", async () => {
    const store = createFallbackMerchantStore();
    render(
      <SoCaiSachExperience
        initialSource="fallback"
        initialState={store.getDemoState()}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: /Khách quét VietQR: 2 tô phở/i,
      }),
    );

    await waitFor(() => {
      expect(screen.getByText("124.150 ₫")).toBeInTheDocument();
      expect(screen.getByText("5.850 ₫")).toBeInTheDocument();
      expect(screen.getByText("14.805.850 ₫")).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: /Đơn tiệc công ty \(Vượt mốc 1 tỷ\)/i,
      }),
    );

    await waitFor(() => {
      expect(screen.getAllByText(/1\.007\.130\.000 ₫/).length).toBeGreaterThan(0);
      expect(
        screen.getByText(/Tiết kiệm thuế hợp pháp nhờ giữ sổ sạch!/i),
      ).toBeInTheDocument();
    });
  });

  it("triages an item in the 15-second Swipe Queue and increments Privacy Shield hidden count", async () => {
    const store = createFallbackMerchantStore();
    render(
      <SoCaiSachExperience
        initialSource="fallback"
        initialState={store.getDemoState()}
      />,
    );

    expect(screen.getByText("Trung tâm Anh ngữ ILA")).toBeInTheDocument();

    const personalButtons = screen.getAllByRole("button", {
      name: /Cá nhân \(Ẩn đời tư\)/i,
    });
    fireEvent.click(personalButtons[1]);

    await waitFor(() => {
      expect(
        screen.queryByText("Trung tâm Anh ngữ ILA"),
      ).not.toBeInTheDocument();
      expect(
        screen.getByText(/Đã ẩn 15 giao dịch chi tiêu cá nhân của chủ hộ/i),
      ).toBeInTheDocument();
    });
  });

  it("allows accepting a bank loan offer into working capital and submitting a custom Analyst offer", async () => {
    const store = createFallbackMerchantStore();
    render(
      <SoCaiSachExperience
        initialSource="live-api"
        initialState={store.getDemoState()}
      />,
    );

    expect(screen.getByText("API Live :3000")).toBeInTheDocument();

    const acceptButtons = screen.getAllByRole("button", {
      name: /Nhận Gói Vay Tín Chấp/i,
    });
    fireEvent.click(acceptButtons[0]);

    await waitFor(() => {
      expect(
        screen.getByText(/Đã giải ngân vào Vốn xoay vòng/i),
      ).toBeInTheDocument();
      expect(screen.getByText("195.000.000 ₫")).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", { name: /\+ Đấu Giá Gói Vay Lên Sàn/i }),
    );

    await waitFor(() => {
      expect(screen.getByText("ACB SME Digital")).toBeInTheDocument();
    });
  });
});
