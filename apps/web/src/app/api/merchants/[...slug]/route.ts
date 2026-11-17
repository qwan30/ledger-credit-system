import { NextResponse } from "next/server";

import { appEnv } from "@/lib/env";
import { handleFallbackMerchantRequest } from "@/lib/merchants/fallback-store";
import { normalizeDemoState } from "@/lib/merchants/normalize";

interface RouteContext {
  params: Promise<{ slug: string[] }>;
}

async function proxyOrFallback(request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const method = request.method.toUpperCase();
  const rawBody = method === "POST" ? await request.text() : undefined;
  const hasJsonBody = Boolean(rawBody && rawBody.trim().length > 0);
  const upstreamUrl = `${appEnv.API_BASE_URL}/merchants/${slug.join("/")}`;

  try {
    const upstreamResponse = await fetch(upstreamUrl, {
      method,
      headers: hasJsonBody ? { "content-type": "application/json" } : undefined,
      body: hasJsonBody ? rawBody : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(3500),
    });

    const upstreamJson = (await upstreamResponse.json()) as Record<
      string,
      unknown
    >;

    if (upstreamJson && "data" in upstreamJson && upstreamJson.data) {
      upstreamJson.data = normalizeDemoState(upstreamJson.data);
    }

    return NextResponse.json(
      { ...upstreamJson, source: "live-api" },
      {
        status: upstreamResponse.status,
        headers: { "x-merchant-engine": "live-api" },
      },
    );
  } catch {
    const fallbackResult = handleFallbackMerchantRequest(method, slug, rawBody);
    return NextResponse.json(
      { ...fallbackResult.body, source: "fallback" },
      {
        status: fallbackResult.status,
        headers: { "x-merchant-engine": "fallback" },
      },
    );
  }
}

export async function GET(request: Request, context: RouteContext) {
  return proxyOrFallback(request, context);
}

export async function POST(request: Request, context: RouteContext) {
  return proxyOrFallback(request, context);
}
