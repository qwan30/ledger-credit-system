import { GET, POST } from "@/app/api/merchants/[...slug]/route";
import { createFallbackMerchantStore } from "@/lib/merchants/fallback-store";

describe("BFF /api/merchants/[...slug] proxy with automatic fallback", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("falls back seamlessly to local engine when upstream :3000 throws network error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed: ECONNREFUSED");
      }),
    );

    const getRes = await GET(
      new Request("http://localhost:3001/api/merchants/demo-state"),
      { params: Promise.resolve({ slug: ["demo-state"] }) },
    );

    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("x-merchant-engine")).toBe("fallback");
    const getBody = (await getRes.json()) as {
      source: string;
      data: { merchant: { businessName: string } };
    };
    expect(getBody.source).toBe("fallback");
    expect(getBody.data.merchant.businessName).toBe("Phở Gia Truyền Bà Tư");

    const postRes = await POST(
      new Request("http://localhost:3001/api/merchants/simulate/vietqr", {
        method: "POST",
        body: JSON.stringify({ amountMinor: "130000", itemLabel: "2 tô phở" }),
      }),
      { params: Promise.resolve({ slug: ["simulate", "vietqr"] }) },
    );

    expect(postRes.status).toBe(200);
    const postBody = (await postRes.json()) as {
      source: string;
      notification: { netPocketMinor: string; taxReservedMinor: string };
    };
    expect(postBody.source).toBe("fallback");
    expect(postBody.notification.netPocketMinor).toBe("124150");
    expect(postBody.notification.taxReservedMinor).toBe("5850");
  });

  it("proxies upstream :3000 response and marks source as live-api when reachable", async () => {
    const upstreamState = createFallbackMerchantStore().getDemoState();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(JSON.stringify({ data: upstreamState }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );

    const res = await GET(
      new Request("http://localhost:3001/api/merchants/demo-state"),
      { params: Promise.resolve({ slug: ["demo-state"] }) },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("x-merchant-engine")).toBe("live-api");
    const body = (await res.json()) as {
      source: string;
      data: { merchant: { taxCode: string } };
    };
    expect(body.source).toBe("live-api");
    expect(body.data.merchant.taxCode).toBe("8129405812-001");
  });
});
