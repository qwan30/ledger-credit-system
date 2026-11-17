# Sổ Cái Sạch & Hộ Chiếu Tín Dụng (Vietnam 2026 Edition)

**Status:** Source-backed product and architecture specification (`measured` against repository source on Node.js 22, NestJS 11, Fastify, Prisma 6, PostgreSQL 17, and Next.js 16).
**Scope:** Non-custodial household business sub-ledger, Decree 141/2026/ND-CP tax comparison engine, Dynamic VietQR + Open Banking AIS triage, and privacy-preserving SHA-256 Credit Passport with multi-bank loan bidding. This repository uses local simulation adapters rather than live bank settlement rails.

---

## 1. Regulatory And Market Context (Vietnam 2026+)

Vietnamese household businesses (*Hộ kinh doanh*) face two structural problems when transitioning from lump-sum tax (*thuế khoán*) to cashflow-declared taxation and formal bank credit:

1. **Commingled bank cashflow:** Sales inflows, supplier payments, and private family expenses land in one personal bank account. Merchants fear tax over-assessment on non-revenue transfers and refuse to expose personal spending narratives to bank underwriters.
2. **Threshold and method uncertainty under Decree 141/2026/ND-CP:** Household businesses crossing the `1,000,000,000` VND (`1 tỷ ₫`) annual gross revenue threshold need exact visibility into exempt status versus Method 1 (revenue ratio) and Method 2 (net income after documented expenses).

**Sổ Cái Sạch & Hộ Chiếu Tín Dụng** resolves both problems on top of the repository's double-entry finance foundation without taking custody of merchant funds:

- **Circular 64/2024/TT-NHNN (Open Banking API):** Simulated non-custodial Account Information Services (AIS) read inflows/outflows while funds remain 100% in the merchant's linked commercial bank account (for example, `Vietcombank (Open API TT64)`).
- **Decree 141/2026/ND-CP (Household Business Tax):** Real-time 1B VND annual threshold radar and dual-method tax comparison using lossless `BigInt` VND integer math.
- **Decree 94/2025/ND-CP & Decision 382/2026 (NHNN Fintech Sandbox):** Open API + alternative credit scoring model that emits a canonical `SHA-256` Credit Passport over verified business metrics while excluding 100% of `PERSONAL` transaction narratives and counterparties.

---

## 2. Core Domain Architecture

```mermaid
flowchart LR
  QR["Dynamic VietQR Inflow"] --> Split["Auto-Split Engine (BigInt VND)"]
  AIS["Open Banking AIS (TT 64/2024)"] --> Triage["15-Second Swipe Triage"]
  Triage -->|BUSINESS_REVENUE / BUSINESS_EXPENSE| Pots["4 Virtual Sub-Ledger Pots"]
  Triage -->|PERSONAL| Shield["Privacy Shield (Excluded from Bank View)"]
  Split --> Pots
  Pots --> Tax["Decree 141/2026 Tax Optimizer"]
  Pots --> Passport["SHA-256 Credit Passport (Sandbox 94/2025 & 382/2026)"]
  Passport --> Market["Multi-Bank Unsecured Loan Marketplace"]
```

### 2.1 Four Virtual Sub-Ledger Pots (Non-Custodial)

All monetary amounts are stored and calculated as integer VND strings (`VndMinorString`, regex `^-?\d+$`) backed by `BigInt` (`Money.vnd(...)`). Floating-point arithmetic is prohibited.

| Pot Field | Vietnamese Label | Role |
|---|---|---|
| `netPocketMinor` | Thực bỏ túi | Spendable net business cashflow after marginal tax reserve |
| `taxReserveMinor` | Quỹ Thuế an toàn | Earmarked VAT + PIT reserve earning simulated overnight yield (`overnightYieldBps`) |
| `workingCapitalMinor` | Vốn xoay vòng | Supplier restocking buffer and destination for accepted bank loan disbursements |
| `personalMinor` | Chi tiêu cá nhân | Household spending segregated from tax deduction and hidden 100% from lenders |

### 2.2 Decree 141/2026/ND-CP Dual-Method Tax Engine

- **Annual exemption threshold:** `thresholdMinor = "1000000000"` (`1,000,000,000` VND).
- **Threshold status:**
  - `EXEMPT_UNDER_1B`: YTD gross revenue `< 900,000,000` VND.
  - `APPROACHING_1B`: YTD gross revenue between `900,000,000` and `1,000,000,000` VND.
  - `TAXABLE_OVER_1B`: YTD gross revenue `> 1,000,000,000` VND.
- **Sector basis-point schedule (`MerchantSector`):**

| Sector | VAT (bps) | PIT on Excess > 1B (bps) | Combined Rate |
|---|---:|---:|---:|
| `RETAIL_GOODS` | 100 (1.0%) | 50 (0.5%) | 1.5% |
| `FNB_MANUFACTURING` | 300 (3.0%) | 150 (1.5%) | 4.5% |
| `SERVICES` | 500 (5.0%) | 200 (2.0%) | 7.0% |
| `PROPERTY_LEASING` | 500 (5.0%) | 500 (5.0%) | 10.0% |

- **Dual-Method Calculation when `ytdGrossRevenue > 1,000,000,000` VND:**
  - **Method 1 (`REVENUE_RATIO`):**
    - `vat = (gross * vatRateBps) / 10_000n`
    - `pit = ((gross - 1_000_000_000n) * pitRateBps) / 10_000n`
  - **Method 2 (`NET_INCOME_DEDUCTION`):**
    - `vat = (gross * vatRateBps) / 10_000n`
    - `netIncome = max(0n, gross - ytdDeductibleExpense)`
    - `pit = (netIncome * 1500n) / 10_000n` (15% PIT on documented net income)
  - When `ytdGrossRevenue <= 1,000,000,000` VND, both methods evaluate to `"0"` and `recommendedMethod = "EXEMPT"`.
  - Above `1,000,000,000` VND, the engine selects the lower legal tax liability (`REVENUE_RATIO` vs `NET_INCOME_DEDUCTION`) and outputs `legalTaxSavedMinor = |method1 - method2|`.

### 2.3 Privacy-Preserving SHA-256 Credit Passport

`credit-passport.policy.ts` evaluates verified business activity without exposing raw personal bank lines:

- **Score & Tier:** `creditScore` in `300..850` mapped to `A_PRIME` (`>= 740`), `B_GROWTH` (`>= 640`), or `C_BUILDING` (`< 640`).
- **Component Metrics:** `cleanQrRatioPercent`, `taxComplianceScore`, `cashflowConsistencyScore`, `eligibleUnsecuredLimitMinor`, and `personalDataHiddenCount`.
- **Cryptographic Attestation:** `sha256ProofHash` (`^[a-f0-9]{64}$`) is computed via `node:crypto` `createHash("sha256")` over canonicalized business aggregates only. Every item triaged as `PERSONAL` increments `personalDataHiddenCount` and is omitted from the hash preimage and lender portal.

---

## 3. API Surface (`/api/v1/merchants`)

All 9 endpoints are specified in [`packages/api-contracts/openapi/openapi.yaml`](../../packages/api-contracts/openapi/openapi.yaml) under the `Merchants` tag and serialize VND values as `VndMinorString` (`^-?\d+$`):

| Method & Path | Request Schema | Response Schema | Purpose |
|---|---|---|---|
| `GET /api/v1/merchants/demo-state` | None | `MerchantDemoStateEnvelope` | Read current profile, virtual pots, tax radar, Credit Passport, swipe queue, ledger feed, and loan offers |
| `POST /api/v1/merchants/simulate/vietqr` | `SimulateVietQrRequest` | `SimulateVietQrEnvelope` | Simulate Dynamic VietQR sale inflow with instant net/tax split notification |
| `POST /api/v1/merchants/simulate/bank-tx` | `SimulateBankTxRequest` | `MerchantDemoStateEnvelope` | Enqueue an Open Banking AIS transfer for merchant swipe triage |
| `POST /api/v1/merchants/swipe-triage/{itemId}` | `SwipeTriageRequest` | `MerchantDemoStateEnvelope` | Classify queued transfer as `BUSINESS_REVENUE`, `BUSINESS_EXPENSE`, or `PERSONAL` |
| `POST /api/v1/merchants/close-day` | None | `CloseDayEnvelope` | Accrue overnight tax-pot yield and recompute SHA-256 Credit Passport |
| `POST /api/v1/merchants/sector` | `UpdateMerchantSectorRequest` | `MerchantDemoStateEnvelope` | Switch merchant sector and recalculate Decree 141/2026 tax comparison |
| `POST /api/v1/merchants/loan-offers` | `CreateLoanOfferRequest` | `MerchantDemoStateEnvelope` | Publish a competing unsecured bank loan offer (`201 Created`) |
| `POST /api/v1/merchants/loan-offers/{offerId}/accept` | None | `MerchantDemoStateEnvelope` | Accept an available loan offer and credit `workingCapitalMinor` |
| `POST /api/v1/merchants/reset-demo` | None | `MerchantDemoStateEnvelope` | Reset seeded showcase state (*Phở Gia Truyền Bà Tư*, YTD `985,000,000` VND) |

---

## 4. Technical Stack And Operational Modes

| Layer | Implementation |
|---|---|
| Backend API | Node.js 22, TypeScript 5.8, NestJS 11, Fastify, Zod boundary validation |
| Core Finance Foundation | Append-only `JournalEntry` + `Posting` ledger, row-level locks, `IdempotencyRecord`, manual credit review, batch close, `AuditEvent` |
| Persistence | PostgreSQL 17 + Prisma 6 schema/migrations (`MerchantBusinessProfile`, `MerchantSwipeItem`, `CreditPassportSnapshot`, `MerchantLoanOffer`) plus zero-Docker `InMemoryMerchantsRepository` |
| API Contracts | OpenAPI 3.1 (`packages/api-contracts/openapi/openapi.yaml`) + generated TypeScript types (`openapi-typescript`) |
| Web & BFF (`apps/web`) | Next.js 16, React 19, Tailwind CSS v4, Web Crypto HMAC-SHA256 session signing, resilient `/api/merchants/[...slug]` proxy with local BigInt fallback store |
| CI Pipeline | GitHub Actions on Node.js 22 (`backend-verify`, `contracts`, `web`) |
