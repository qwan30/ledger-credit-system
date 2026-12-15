# Sổ Cái Sạch & Hộ Chiếu Tín Dụng (Ledger Credit System: Vietnam 2026 Edition)

[![Node.js 22](https://img.shields.io/badge/Node.js-22-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![NestJS 11](https://img.shields.io/badge/NestJS-11-E0234E?style=for-the-badge&logo=nestjs&logoColor=white)](https://nestjs.com/)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![TypeScript 5.8](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Prisma 6](https://img.shields.io/badge/Prisma-6-2D3748?style=for-the-badge&logo=prisma&logoColor=white)](https://www.prisma.io/)
[![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-316192?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![OpenAPI 3.1](https://img.shields.io/badge/OpenAPI-3.1-6BA539?style=for-the-badge&logo=openapiinitiative&logoColor=white)](packages/api-contracts/openapi/openapi.yaml)

**Non-custodial household business sub-ledger, Decree 141/2026/ND-CP tax optimizer, and privacy-preserving SHA-256 Credit Passport + Multi-Bank Lending Marketplace**, built on a double-entry TypeScript finance backend (`NestJS 11 + Fastify + Prisma 6 + Next.js 16`).

[quanmariodev.id.vn](https://quanmariodev.id.vn/)

> **Scope Note (`measured` against repository source):**
> Banking inflows (Circular 64/2024/TT-NHNN Open API AIS), Dynamic VietQR splits, overnight tax-pot yield, and NHNN Sandbox (Decree 94/2025 & Decision 382/2026) lender bids run against deterministic domain policies and local simulation adapters. Live commercial bank settlement is not claimed.
>
> **Vietnam 2026 Spec:** [`docs/00-overview/so-cai-sach-2026.md`](docs/00-overview/so-cai-sach-2026.md) | **OpenAPI 3.1 Contract:** [`packages/api-contracts/openapi/openapi.yaml`](packages/api-contracts/openapi/openapi.yaml) | **Docs Index:** [`docs/00_index.md`](docs/00_index.md)

---

## Product Pillars (Vietnam 2026+)

| Pillar | Regulatory Alignment | Source-Backed Capability |
|---|---|---|
| **Non-Custodial Sub-Ledger & Dynamic VietQR** | Circular 64/2024/TT-NHNN (Open Banking API) | Funds remain 100% in the merchant's linked bank account while inflows split into 4 virtual pots (`Thực bỏ túi`, `Quỹ Thuế an toàn`, `Vốn xoay vòng`, `Cá nhân`) and ambiguous AIS transfers enter a 15-second swipe triage queue |
| **1B VND Threshold Radar & Dual-Method Tax Engine** | Decree 141/2026/ND-CP (Household Business Tax) | Tracks YTD gross revenue against the `1,000,000,000` VND exemption threshold and compares **Method 1 (`REVENUE_RATIO`)** vs **Method 2 (`NET_INCOME_DEDUCTION`)** across 4 business sectors using exact `BigInt` VND math |
| **Privacy-Preserving Credit Passport** | Decree 94/2025/ND-CP & Decision 382/2026 (NHNN Fintech Sandbox) | Computes credit score (`300..850`), tier (`A_PRIME`, `B_GROWTH`, `C_BUILDING`), unsecured limit, and a canonical `SHA-256` proof (`sha256ProofHash`) excluding 100% of `PERSONAL` spending narratives |
| **Multi-Bank Unsecured Lending Marketplace** | Open API Credit Underwriting | Bank analysts verify the merchant's cryptographic Credit Passport, publish competing loan offers, and disburse accepted offers into `workingCapitalMinor` |
| **Steel Finance Foundation** | Double-Entry & Audit Controls | Append-only `JournalEntry` + `Posting` ledger, row-level locks, durable `IdempotencyRecord` keys, manual credit review, batch close, and append-only `AuditEvent` history |

---

## System Architecture

```mermaid
flowchart TB
  UI["Next.js 16 + React 19 Cockpit & Bank Portal (apps/web)"] --> BFF["HMAC-SHA256 Signed Session & Resilient BFF Proxy"]
  BFF --> API["NestJS 11 + Fastify API (/api/v1)"]
  API --> Merchants["Merchants: VietQR, Swipe Triage, Tax 2026, Credit Passport"]
  API --> Ledger["Append-Only Double-Entry Ledger"]
  API --> Transfers["Idempotent Transfers & External Rail Simulators"]
  API --> Credit["Credit Assessment & Manual Review"]
  API --> Batch["End-of-Day Batch Close"]
  API --> Ops["Ops Recovery & Audit Search"]
  Merchants --> DB[("PostgreSQL 17 via Prisma 6 / Zero-Docker Seeded Store")]
  Ledger --> DB
  Transfers --> DB
  Credit --> DB
  Batch --> DB
  Ops --> DB
```

---

## Decree 141/2026/ND-CP Tax & Money Invariants

- **Lossless VND Representation:** Every monetary calculation uses `BigInt` (`Money.vnd(...)`). Across JSON contracts (`packages/api-contracts`), VND amounts serialize as integer strings matching `^-?\d+$` (`VndMinorString`), eliminating IEEE-754 floating-point drift.
- **Annual Exemption Threshold:** `1,000,000,000` VND (`"1000000000"`). YTD revenue `<= 1B` VND yields `"0"` tax under both methods (`recommendedMethod = "EXEMPT"`).
- **Dual-Method Comparison above 1B VND:**
  - **Method 1 (`REVENUE_RATIO`):** Sector VAT on gross revenue + sector PIT on `(gross - 1,000,000,000)` (`RETAIL_GOODS`: 1.0% VAT / 0.5% PIT; `FNB_MANUFACTURING`: 3.0% VAT / 1.5% PIT; `SERVICES`: 5.0% VAT / 2.0% PIT; `PROPERTY_LEASING`: 5.0% VAT / 5.0% PIT).
  - **Method 2 (`NET_INCOME_DEDUCTION`):** Sector VAT on gross revenue + `15%` PIT on `max(0, gross - ytdDeductibleExpense)`.
  - Outputs `recommendedMethod` and exact `legalTaxSavedMinor`.

---

## Backend Modules & API Surface

| Module | Base Route / Scope | Responsibility |
|---|---|---|
| `Merchants` | `/api/v1/merchants/*` (9 endpoints) | Household sub-ledger state, VietQR inflow split, Open Banking AIS swipe triage, Decree 141/2026 tax comparison, SHA-256 Credit Passport, and multi-bank loan offers |
| `Auth` | `/api/v1/auth/*` | Password/token-exchange login, refresh token rotation, logout, principals, and role guards |
| `Accounts` & `Ledger` | `/api/v1/accounts/*` | Account balances, cursor-paginated ledger entries, append-only `JournalEntry` and `Posting` mutations |
| `Transfers` & `Integrations` | `/api/v1/transfers/*`, `/api/v1/integrations/*` | Durable idempotent internal/external transfers and signed external rail callbacks |
| `Credit` | `/api/v1/credit-assessments/*` | Customer credit snapshots, deterministic scoring, and analyst approval/rejection |
| `Batch` | `/api/v1/batch-runs/*` | Sharded end-of-day interest close and retryable item execution |
| `Ops` & `Audit` | `/api/v1/ops/*` | Transfer inspection, redrive, reconcile, credit review, batch retry, and append-only audit search |

---

## Quick Start

### 1. Instant Zero-Docker Evaluation (3-in-1 Web Cockpit + Seeded Showcase API)

The `Merchants` showcase (`Phở Gia Truyền Bà Tư`, YTD revenue `985,000,000` VND) runs out of the box with `InMemoryMerchantsRepository` and a resilient Next.js BFF fallback engine:

```powershell
npm ci
npm run build
npm run start
```

In a second terminal, start the Next.js 16 web experience:

```powershell
npm run web:dev
```

Open `http://localhost:3001` (or `http://localhost:3000/docs` for Swagger UI and `http://localhost:3000/api/v1/merchants/demo-state` for the live JSON state).

### 2. Full PostgreSQL 17 + Prisma 6 Stack

```powershell
npm ci
docker compose up -d postgres
Copy-Item .env.example .env
npm run prisma:generate
npm run prisma:migrate:dev
npm run prisma:seed
npm run start:dev
```

Health and OpenAPI endpoints:

```text
http://localhost:3000/api/v1/health/live
http://localhost:3000/api/v1/health/ready
http://localhost:3000/api/v1/merchants/demo-state
http://localhost:3000/docs
```

---

## Verification & CI Gates

All CI jobs run on **Node.js 22** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml): `backend-verify`, `contracts`, and `web`) and container builds target `node:22-alpine` ([`Dockerfile`](Dockerfile)):

```powershell
npm run lint
npm run typecheck
npm run build
npm run test:unit
npm run test:cov -- src
npm run contracts:check
npm run web:typecheck
npm run web:lint
npm run web:test
npm run web:build
npm run verify:full
```

`npm run verify:full` requires PostgreSQL (via Docker Compose or local Postgres 17) to run migrations, unit tests, integration tests, build, and batch benchmark smoke verification.

---

## Documentation Map

| Area | Primary Document |
|---|---|
| **Vietnam 2026 Product & Domain Spec** | [`docs/00-overview/so-cai-sach-2026.md`](docs/00-overview/so-cai-sach-2026.md) |
| **Documentation Index** | [`docs/00_index.md`](docs/00_index.md) / [`docs/README.md`](docs/README.md) |
| **Core Finance Foundation** | [`docs/00-overview/project-foundation.md`](docs/00-overview/project-foundation.md) |
| **Architecture & ADRs** | [`docs/04-architecture/architecture.md`](docs/04-architecture/architecture.md) |
| **OpenAPI 3.1 Source of Truth** | [`packages/api-contracts/openapi/openapi.yaml`](packages/api-contracts/openapi/openapi.yaml) |
| **Database & Migrations** | [`docs/06-database/db-schema.md`](docs/06-database/db-schema.md) |
| **Testing & Verification** | [`docs/09-testing/test-strategy.md`](docs/09-testing/test-strategy.md) |
| **Runtime Operations** | [`docs/11-operations/runtime-operations.md`](docs/11-operations/runtime-operations.md) |

---

## Security & Auditability Controls

- **Boundary Validation:** External inputs are validated with Zod schemas at controllers and BFF handlers.
- **Signed Web Sessions:** Next.js middleware and server routes verify session cookies with Web Crypto `HMAC-SHA256` (`SESSION_SECRET`).
- **Privacy Segregation:** `PERSONAL` transactions are excluded from `CreditPassportSummary.sha256ProofHash` and lender views.
- **Append-Only Ledger & Idempotency:** Core transfers and credit assessments enforce `Idempotency-Key` headers, row-level locks, and append-only `JournalEntry`/`AuditEvent` persistence.
- **Runtime Hardening:** Fastify registers `@fastify/helmet`, `@fastify/rate-limit`, correlation IDs, and Pino header redaction. Restrict `CORS` allowed origins and set production secrets before external deployment.
