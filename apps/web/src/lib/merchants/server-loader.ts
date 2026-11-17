import { appEnv } from "@/lib/env";
import { getSharedFallbackMerchantStore } from "@/lib/merchants/fallback-store";
import { normalizeDemoState } from "@/lib/merchants/normalize";
import type { EngineSource, MerchantDemoState } from "@/lib/merchants/types";

export async function loadInitialMerchantDemo(): Promise<{
  state: MerchantDemoState;
  source: EngineSource;
}> {
  try {
    const response = await fetch(`${appEnv.API_BASE_URL}/merchants/demo-state`, {
      cache: "no-store",
      signal: AbortSignal.timeout(1200),
    });

    if (response.ok) {
      const payload = (await response.json()) as { data?: unknown };
      if (payload && payload.data) {
        return {
          state: normalizeDemoState(payload.data),
          source: "live-api",
        };
      }
    }
  } catch {
    return {
      state: getSharedFallbackMerchantStore().getDemoState(),
      source: "fallback",
    };
  }

  return {
    state: getSharedFallbackMerchantStore().getDemoState(),
    source: "fallback",
  };
}
