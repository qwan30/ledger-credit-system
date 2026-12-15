# Payment dispatch, reconciliation and recovery

## Local fixture

Use a dedicated PostgreSQL 17 database with the project install, Prisma generate, migration deploy and seed commands. The demo seed provisions USD transfer clearing and settlement accounts. Merchant account categories and postings are defined separately. Configure all transfer currencies with their corresponding system accounts before accepting live payments.

Start the synthetic provider with `npx tsx scripts/payment-rail-simulator/server.ts`. Set RAIL_SIMULATOR_PORT, RAIL_SIMULATOR_TOKEN and RAIL_SIMULATOR_STORE to a loopback port, a generated secret and an isolated file outside the source tree. Set PAYMENT_RAIL_SIMULATOR_URL and PAYMENT_RAIL_SIMULATOR_TOKEN on the API. Choose the dedup contract only when the fixture enforces the 24-hour guarantee.

Start the API and web with `npm run start:dev` and `npm run web:dev`. Open /ops/settlement using an active operator identity binding and an ops-api token exchange. Register the provider, kind, currency and cutoff. Import a normalized statement JSON document. Inspect current matches and cases before closing.

| Signal | Action |
| --- | --- |
| Aged READY | Check worker readiness, lease, next eligible time and provider capacity. Restore the worker or redrive through the same dispatch mechanism |
| Aged uncertain send | Query the original reference. A temporary miss leaves receipt uncertain. Verify the dedup contract for any automatic resend |
| ACK with no final result | Wait for or query authoritative evidence. Keep clearing pending |
| Missing statement | Keep the period incomplete. Import later evidence as a new revision |
| Wrong money or terminal conflict | Check the provider observation, exact journal and case history. Assign review and retain exposure where warranted |

## Cutover and rollback

1. Apply schema additions and collect a read-only snapshot of pending references, pg-boss activity, journals and projections. Run `npx tsx scripts/payment-integrity/classify-pending.ts` to retain per-reference decisions in JSONL.
2. Quiesce transfer creation at ingress and stop every old app process capable of publishing or executing a legacy submission. Record active jobs and references. Let bounded in-flight calls drain, or classify their outcomes as uncertain before any worker ownership changes.
3. Start the candidate with PAYMENT_DISPATCH_PAUSED=true. Check DB, provider read access and backlog counts. Historical SUBMITTED records indicate local intent saved. A redrive of a historical transfer schedules a query. It preserves any uncertainty about the first attempt.
4. Enable the new dispatcher after the previous producer and workers have stopped. Reopen ingress and verify that a new journal and its outbox row become visible together. Track the oldest eligible dispatch, provider errors, unprocessed observations and case SLA.
5. To roll back, quiesce writes and stop new dispatch across the fleet. Retain the additive schema and every durable job. A UI or read API rollback can keep the candidate as payment writer. An old payment writer requires explicit routing fences and ownership inventory because it cannot consume candidate outbox records or replay candidate actor-scoped idempotency.

## Restore exercise

Restore into an isolated target with dispatch paused and external writes disabled. Record the PostgreSQL backup position, recovery target and readiness time. Enumerate the independent provider acceptance ledger from the restore point onward. Recover and validate provider evidence by reference and hold ambiguous or missing references for Ops. Verify coverage before releasing restored first-send work. Compare exact journal effects, balances, observation IDs, matches, current case versions and statement controls. Measure RPO from the last recoverable write and RTO from failure to readiness. Record backlog drain time separately.

## Replay

Install dependencies with `npm ci`, generate the Prisma client with `npx prisma generate` and run `npm run contracts:generate` for the web client. Create a fresh loopback PostgreSQL database named `integrity_*` for each replay. Set `DATABASE_URL` and `INTEGRITY_DATABASE_URL` to that fixture, then run `npx prisma migrate deploy`. The runner creates its own demo accounts, authorization bindings and provider store.

```sh
node --import tsx scripts/payment-integrity/run-crash.ts B after-commit-silent evidence/replay/b-first-send
node --import tsx scripts/payment-integrity/run-crash.ts B lost-ack-dedup evidence/replay/b-lost-ack
```

Successful B recoveries continue through statement import, exact match and close. Each run retains HTTP and process boundaries, ledger and provider evidence, and a summary when the oracle passes.

Reconstruct A at revision `b1fff1a3eeb13f6b14fad7d23608afbf503ad6be` with the captured `phase0/baseline-source/A-source.patch`. Install dependencies and generate the client separately in that checkout. Copy `scripts/payment-integrity/app-child.ts` and `scripts/payment-integrity/rail-evidence.ts` from the candidate to the same paths in A. Use `INTEGRITY_BASELINE_RUNTIME` for A and `INTEGRITY_PRODUCT_SOURCE` for its Git source fingerprint. Set the A observation window to at least 75 seconds to check that the reconciliation job has actually run.

For a load comparison, set `INTEGRITY_K6` and `INTEGRITY_CREATEDB` to the local k6 and PostgreSQL binaries. Pass a frozen input design and fresh output directory to `run-load-pairs.ts`. The harness retains a copy of the design and the raw journal, provider, k6 and timing records for each variant. To resume an interrupted batch, pass the saved design and original output directory with `--resume`. An incomplete run stays on disk, and its rerun uses a new fixture database. Use `INTEGRITY_LOAD_PROFILE=1` only on a separate `run-load.ts` invocation, since sampling adds database and OS work.

With `INTEGRITY_PG_BIN` set to the directory containing `postgres`, `pg_ctl`, `pg_basebackup` and `psql`, run `run-pitr-drill.ts` or `run-cutover-drill.ts` under tsx. Pass a fresh `phase8/pitr-*` or `phase8/cutover-*` destination, respectively. Both create their own loopback clusters and use the independent synthetic rail. Keep the summary, process logs and timeline together to reproduce the recovery finding.

### Replay the verification suite

Use Node 22, PostgreSQL 17 and k6 on loopback. Keep `DATABASE_URL` and `INTEGRITY_DATABASE_URL` on the same disposable `integrity_*` database. The seed, mutation and reconciliation runners create their own databases using a local role with CREATEDB. Use unused output paths.

```sh
node --import tsx scripts/payment-integrity/run-seeded.ts 20261211 7 evidence/seeded
node --import tsx scripts/payment-integrity/run-seeded.ts 20261228 2 evidence/seeded-extra
node --import tsx scripts/payment-integrity/run-oracle-mutations.ts evidence/mutations
node --import tsx scripts/payment-integrity/run-reconciliation-benchmark.ts evidence/recon 30 500
```

For each row below, create a fresh database, deploy migrations from the corresponding variant and run the command from the candidate directory. Set `INTEGRITY_RATE_UNIT_SECONDS=8` and clear all optional load overrides between runs. For fault rows, invoke `node --import tsx scripts/payment-integrity/run-fault-load.ts <variant> <scenario> <output>` and set the duration and observation variables as shown. Preserve 45 seconds of background drain.

| Variant | Scenario | INTEGRITY_FAULT_LOAD_SECONDS | INTEGRITY_FAULT_OBSERVATION_MS |
| --- | --- | ---: | ---: |
| A and B separately | commit-before-submit | 110 | 80000 |
| B | lost-ack-dedup | 90 | 80000 |
| B | lost-ack-no-dedup | 90 | 80000 |
| B | lost-ack-no-dedup-review | 170 | 145000 |

Check `eligible`, `missedBarrier`, `failure`, `background.dropped`, `background.unresolved` and `background.drainMet` even on exit zero. Use `recovery.final.provider` for admission counts. In the hidden-query run the worker enters REVIEW on its own. The runner subsequently invokes reconciliation with an Ops token to verify case creation.

Use `INTEGRITY_LOAD_MIXED=1` and `node --import tsx scripts/payment-integrity/run-load.ts B 3 32 evidence/mixed` for the merchant run. For the separate throttle exercise use `INTEGRITY_RATE_UNIT_SECONDS=2`, `INTEGRITY_BLOCKED_MS=5000`, `INTEGRITY_LOAD_DRAIN_SECONDS=75` and `node --import tsx scripts/payment-integrity/run-load.ts B 16 20 evidence/throttle`. Confirm later admission for every rate-limited reference.

Run TLC from `scripts/payment-integrity/model` using `java -cp <tla2tools.jar> tlc2.TLC -config dedup.cfg PaymentDispatch.tla`. Repeat with `no-dedup.cfg`. The two `mutation-*.cfg` configurations must produce counterexamples. Keep model traces separate from the PostgreSQL mutation evidence.
