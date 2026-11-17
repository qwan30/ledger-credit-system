import { APP_GUARD, Reflector } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { Test } from "@nestjs/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { AuthIdentityService } from "@/common/auth/auth-identity.service";
import { AuthGuard } from "@/common/auth/auth.guard";
import { RolesGuard } from "@/common/auth/roles.guard";
import { HttpExceptionFilter } from "@/common/errors/http-exception.filter";
import { MerchantsModule } from "@/modules/merchants/merchants.module";

describe("MerchantsController HTTP journey", () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    const testingModule = await Test.createTestingModule({
      imports: [MerchantsModule],
      providers: [
        Reflector,
        {
          provide: AuthIdentityService,
          useValue: {
            authenticateAccessToken: () => Promise.reject(new Error("Should bypass auth for @Public routes"))
          }
        },
        {
          provide: APP_GUARD,
          useClass: AuthGuard
        },
        {
          provide: APP_GUARD,
          useClass: RolesGuard
        }
      ]
    }).compile();

    app = testingModule.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.setGlobalPrefix("api/v1");
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it("executes full unauthenticated E2E HTTP journey across all 9 endpoints", async () => {
    const initialRes = await app.inject({
      method: "GET",
      url: "/api/v1/merchants/demo-state"
    });
    expect(initialRes.statusCode).toBe(200);
    const initialBody = initialRes.json();
    expect(initialBody.data.merchant.id).toBe("merchant-pho-ba-tu");
    expect(initialBody.data.tax.status).toBe("APPROACHING_1B");

    const vietQrRes = await app.inject({
      method: "POST",
      url: "/api/v1/merchants/simulate/vietqr",
      payload: {
        amountMinor: "130000",
        itemLabel: "2 tô phở bò"
      }
    });
    expect(vietQrRes.statusCode).toBe(200);
    expect(vietQrRes.json().notification.taxReservedMinor).toBe("5850");
    expect(vietQrRes.json().notification.netPocketMinor).toBe("124150");

    const bankTxRes = await app.inject({
      method: "POST",
      url: "/api/v1/merchants/simulate/bank-tx",
      payload: {
        direction: "OUTFLOW",
        amountMinor: "2400000",
        counterpartyName: "Gia vị Quế Hồi Lạng Sơn",
        bankNarrative: "Thanh toan nguyen lieu nau nuoc dung"
      }
    });
    expect(bankTxRes.statusCode).toBe(200);
    expect(bankTxRes.json().data.swipeQueue).toHaveLength(4);

    const swipeRes = await app.inject({
      method: "POST",
      url: "/api/v1/merchants/swipe-triage/swipe-catering-saoviet",
      payload: {
        classification: "BUSINESS_REVENUE"
      }
    });
    expect(swipeRes.statusCode).toBe(200);
    expect(swipeRes.json().data.tax.status).toBe("TAXABLE_OVER_1B");
    expect(swipeRes.json().data.tax.recommendedMethod).toBe("REVENUE_RATIO");

    const closeRes = await app.inject({
      method: "POST",
      url: "/api/v1/merchants/close-day"
    });
    expect(closeRes.statusCode).toBe(200);
    expect(closeRes.json().closeSummary.newPassportHash).toMatch(/^[a-f0-9]{64}$/);

    const sectorRes = await app.inject({
      method: "POST",
      url: "/api/v1/merchants/sector",
      payload: {
        sector: "RETAIL_GOODS"
      }
    });
    expect(sectorRes.statusCode).toBe(200);
    expect(sectorRes.json().data.merchant.sector).toBe("RETAIL_GOODS");

    const offerRes = await app.inject({
      method: "POST",
      url: "/api/v1/merchants/loan-offers",
      payload: {
        lenderName: "VietinBank FastSME",
        productName: "Vốn Tín Chấp QR Sạch",
        maxAmountMinor: "150000000",
        annualInterestRatePercent: 7.4,
        tenorMonths: 12,
        reviewerNote: "Hạn mức duyệt tự động"
      }
    });
    expect(offerRes.statusCode).toBe(201);
    const createdOfferId = offerRes.json().data.loanOffers[0].id as string;

    const acceptRes = await app.inject({
      method: "POST",
      url: `/api/v1/merchants/loan-offers/${createdOfferId}/accept`
    });
    expect(acceptRes.statusCode).toBe(200);
    expect(acceptRes.json().data.loanOffers[0].status).toBe("ACCEPTED");

    const invalidRes = await app.inject({
      method: "POST",
      url: "/api/v1/merchants/simulate/vietqr",
      payload: {
        amountMinor: "123.45"
      }
    });
    expect(invalidRes.statusCode).toBe(422);

    const notFoundRes = await app.inject({
      method: "POST",
      url: "/api/v1/merchants/swipe-triage/non-existent-id",
      payload: {
        classification: "PERSONAL"
      }
    });
    expect(notFoundRes.statusCode).toBe(404);

    const resetRes = await app.inject({
      method: "POST",
      url: "/api/v1/merchants/reset-demo"
    });
    expect(resetRes.statusCode).toBe(200);
    expect(resetRes.json().data.merchant.sector).toBe("FNB_MANUFACTURING");
    expect(resetRes.json().data.tax.ytdGrossRevenueMinor).toBe("985000000");
  });
});
