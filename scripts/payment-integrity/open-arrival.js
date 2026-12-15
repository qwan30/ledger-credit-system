import http from "k6/http";
import { check } from "k6";
import exec from "k6/execution";
import { Counter } from "k6/metrics";

const config = JSON.parse(open(__ENV.INTEGRITY_K6_CONFIG));
const rejected = new Counter("transfer_responses_rejected");
const measuredIterations = new Counter("transfer_iterations_measured");
const merchantIterations = { capture: new Counter("capture_iterations"), refund: new Counter("refund_iterations") };
const arrival = {
  executor: "constant-arrival-rate",
  rate: config.rate,
  timeUnit: config.timeUnitSeconds + "s",
  preAllocatedVUs: config.vus,
  maxVUs: config.maxVus,
};
const measuredStart = config.warmupSeconds > 0 ? config.warmupSeconds + 2 : 0;

export const options = {
  discardResponseBodies: true,
  scenarios: {
    ...(config.warmupSeconds > 0 ? {
      warmup: { ...arrival, duration: config.warmupSeconds + "s", gracefulStop: "2s" },
    } : {}),
    transfers: {
      ...arrival,
      startTime: measuredStart + "s",
      duration: config.duration + "s",
    },
    ...(config.mixedOrderId ? {
      captures: { ...arrival, exec: "capture", startTime: measuredStart + "s", duration: config.duration + "s" },
      refunds: {
        ...arrival, exec: "refund", rate: 1, timeUnit: "4s", startTime: measuredStart + "s",
        duration: config.duration + "s",
      },
    } : {}),
  },
  thresholds: { "http_req_duration{scenario:transfers}": ["p(99)>=0"] },
  summaryTrendStats: ["count", "min", "med", "p(95)", "p(99)", "max"],
};

export default function () {
  const index = exec.scenario.iterationInTest;
  const warmup = exec.scenario.name === "warmup";
  const cohort = warmup ? "warmup" : config.cohort;
  const response = http.post(config.origin + "/api/v1/transfers", JSON.stringify({
    sourceAccountId: config.accountId,
    destination: {
      type: "EXTERNAL_BANK", provider: config.provider, bankCode: "BANK01",
      accountNumber: "12345678", accountName: "Synthetic Load Fixture",
    },
    amount: { currency: "USD", minorUnits: "1" },
  }), {
    headers: {
      Authorization: "Bearer " + __ENV.INTEGRITY_CUSTOMER_TOKEN,
      "Content-Type": "application/json",
      "Idempotency-Key": cohort + "-" + index,
    },
    timeout: "15s",
  });
  rejected.add(response.status === 202 ? 0 : 1);
  if (!warmup) measuredIterations.add(1);
  check(response, { "intent accepted": (result) => result.status === 202 });
}

function merchant(path, body, action) {
  const index = exec.scenario.iterationInTest;
  const response = http.post(config.origin + "/api/v1/merchant-payments" + path, JSON.stringify(body), {
    headers: {
      Authorization: "Bearer " + __ENV.INTEGRITY_CUSTOMER_TOKEN,
      "Content-Type": "application/json",
      "Idempotency-Key": action + "-" + index,
    },
    timeout: "15s",
  });
  rejected.add(response.status === 202 ? 0 : 1);
  merchantIterations[action].add(1);
  check(response, { "merchant intent accepted": (result) => result.status === 202 });
}

export function capture() {
  merchant("", { amountMinor: "10000", currency: "VND" }, "capture");
}

export function refund() {
  merchant("/" + config.mixedOrderId + "/refunds", { amountMinor: "100" }, "refund");
}
