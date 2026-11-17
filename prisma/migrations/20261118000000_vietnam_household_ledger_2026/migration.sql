-- CreateEnum
CREATE TYPE "MerchantSector" AS ENUM ('RETAIL_GOODS', 'FNB_MANUFACTURING', 'SERVICES', 'PROPERTY_LEASING');

-- CreateEnum
CREATE TYPE "MerchantTxDirection" AS ENUM ('INFLOW', 'OUTFLOW');

-- CreateEnum
CREATE TYPE "SwipeTriageCategory" AS ENUM ('BUSINESS_REVENUE', 'BUSINESS_EXPENSE', 'PERSONAL');

-- CreateEnum
CREATE TYPE "SwipeItemStatus" AS ENUM ('PENDING', 'TRIAGED');

-- CreateEnum
CREATE TYPE "CreditPassportTier" AS ENUM ('A_PRIME', 'B_GROWTH', 'C_BUILDING');

-- CreateEnum
CREATE TYPE "MerchantLoanOfferStatus" AS ENUM ('AVAILABLE', 'ACCEPTED');

-- CreateTable
CREATE TABLE "merchant_business_profile" (
    "id" TEXT NOT NULL,
    "businessName" TEXT NOT NULL,
    "ownerName" TEXT NOT NULL,
    "taxCode" TEXT NOT NULL,
    "sector" "MerchantSector" NOT NULL,
    "linkedBankName" TEXT NOT NULL,
    "linkedAccountMasked" TEXT NOT NULL,
    "qrCounterCode" TEXT NOT NULL,
    "overnightYieldBps" INTEGER NOT NULL DEFAULT 350,
    "ytdGrossRevenueMinor" BIGINT NOT NULL DEFAULT 0,
    "ytdDeductibleExpenseMinor" BIGINT NOT NULL DEFAULT 0,
    "netPocketMinor" BIGINT NOT NULL DEFAULT 0,
    "taxReserveMinor" BIGINT NOT NULL DEFAULT 0,
    "workingCapitalMinor" BIGINT NOT NULL DEFAULT 0,
    "personalMinor" BIGINT NOT NULL DEFAULT 0,
    "accruedYieldMinor" BIGINT NOT NULL DEFAULT 0,
    "personalDataHiddenCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_business_profile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_swipe_item" (
    "id" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "direction" "MerchantTxDirection" NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "counterpartyName" TEXT NOT NULL,
    "bankNarrative" TEXT NOT NULL,
    "aiSuggestedCategory" "SwipeTriageCategory" NOT NULL,
    "aiConfidencePercent" INTEGER NOT NULL,
    "aiReason" TEXT NOT NULL,
    "finalClassification" "SwipeTriageCategory",
    "status" "SwipeItemStatus" NOT NULL DEFAULT 'PENDING',
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "triagedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "merchant_swipe_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_passport_snapshot" (
    "id" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "creditScore" INTEGER NOT NULL,
    "tier" "CreditPassportTier" NOT NULL,
    "eligibleUnsecuredLimitMinor" BIGINT NOT NULL,
    "cleanQrRatioPercent" INTEGER NOT NULL,
    "taxComplianceScore" INTEGER NOT NULL,
    "cashflowConsistencyScore" INTEGER NOT NULL,
    "personalDataHiddenCount" INTEGER NOT NULL,
    "sha256ProofHash" TEXT NOT NULL,
    "sandboxBadge" TEXT NOT NULL,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credit_passport_snapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_loan_offer" (
    "id" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "lenderName" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "maxAmountMinor" BIGINT NOT NULL,
    "annualInterestRatePercent" DOUBLE PRECISION NOT NULL,
    "tenorMonths" INTEGER NOT NULL,
    "reviewerNote" TEXT,
    "status" "MerchantLoanOfferStatus" NOT NULL DEFAULT 'AVAILABLE',
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "merchant_loan_offer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "merchant_business_profile_taxCode_key" ON "merchant_business_profile"("taxCode");

-- CreateIndex
CREATE INDEX "merchant_swipe_item_merchantId_status_idx" ON "merchant_swipe_item"("merchantId", "status");

-- CreateIndex
CREATE INDEX "credit_passport_snapshot_merchantId_generatedAt_idx" ON "credit_passport_snapshot"("merchantId", "generatedAt");

-- CreateIndex
CREATE INDEX "merchant_loan_offer_merchantId_status_idx" ON "merchant_loan_offer"("merchantId", "status");

-- AddForeignKey
ALTER TABLE "merchant_swipe_item" ADD CONSTRAINT "merchant_swipe_item_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "merchant_business_profile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_passport_snapshot" ADD CONSTRAINT "credit_passport_snapshot_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "merchant_business_profile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_loan_offer" ADD CONSTRAINT "merchant_loan_offer_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "merchant_business_profile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
