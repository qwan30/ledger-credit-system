# Environment Variables

Values are sourced from `.env.example`. Replace demo values outside local development.

| Variable | Purpose |
|---|---|
| `PORT` | Backend HTTP port |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Internal JWT signing secret |
| `SUPPORTED_CURRENCIES` | Comma-separated supported currency list |
| `BUSINESS_TIMEZONE` | Business time zone |
| `CLOSE_WINDOW_CRON` | Batch close schedule |
| `BATCH_SHARD_SIZE` | Batch chunk size |
| `BATCH_WORKER_CONCURRENCY` | Batch worker concurrency |
| `SCORE_APPROVE_THRESHOLD` | Credit auto/approval threshold input |
| `SCORE_REJECT_THRESHOLD` | Credit rejection threshold input |
| `RATE_LIMIT_MAX` | Fastify rate limit max requests |
| `RATE_LIMIT_WINDOW_MS` | Rate limit window |
| `EXTERNAL_RAIL_DEFAULT_PROVIDER` | Default rail provider |
| `EXTERNAL_RAIL_CALLBACK_SECRET` | Provider callback shared secret. In production, configure a randomly generated secret of at least 32 characters. |
| `EXTERNAL_RAIL_RECONCILIATION_MIN_AGE_SECONDS` | Minimum pending age and retry delay for the scheduled pg-boss scan. Defaults to 300 seconds. The scan only queries the provider after a recorded acknowledgement. Ops can inspect and redrive transfers without one. |
| `EXTERNAL_SIMULATOR_SETTLEMENT_DELAY_MS` | Simulator settlement delay |
| `INTEREST_RATE_BPS` | Batch interest rate in basis points |
| `AUTH_ACCESS_TTL_SECONDS` | Access token lifetime |
| `AUTH_REFRESH_TTL_SECONDS` | Refresh token lifetime |
| `AUTH_INTERNAL_ISSUER` | Internal auth issuer |
| `AUTH_CUSTOMER_AUDIENCE` | Customer API audience |
| `AUTH_OPERATOR_AUDIENCE` | Operator API audience |
| `AUTH_OIDC_ISSUER` | Optional OIDC issuer |
| `AUTH_OIDC_JWKS_URI` | Optional OIDC JWKS URI |
| `AUTH_OIDC_AUDIENCE` | Optional OIDC audience |
# Payment integrity

| Variable | Purpose |
| --- | --- |
| PAYMENT_DISPATCH_PAUSED | Set to true to suspend candidate dispatch while preserving newly committed work. Default false |
| PAYMENT_RAIL_SIMULATOR_URL | Loopback HTTP origin of the independent synthetic rail |
| PAYMENT_RAIL_SIMULATOR_TOKEN | Token for the synthetic rail origin. Required when that origin is configured |
| PAYMENT_RAIL_SIMULATOR_CONTRACT | synthetic-no-dedup-v1 by default. Set synthetic-dedup-24h-v1 when the rail enforces the retry window |
| RAIL_SIMULATOR_PORT | HTTP port for the separate provider fixture |
| RAIL_SIMULATOR_TOKEN | Bearer token for the separate provider fixture |
| RAIL_SIMULATOR_STORE | Durable JSONL path for the separate provider fixture |
