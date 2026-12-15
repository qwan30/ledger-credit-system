# Payment integrity verification

The replay uses local, synthetic traffic. The API, PostgreSQL 17.12, pg-boss 10.4.2 and the synthetic rail run in separate processes where applicable. The runner confirms the barrier using an independent database connection, stops the target with SIGKILL and verifies exact posting directions, account categories, source account, currency, balance and provider admissions after restart.

## Observed failure and recovery

| Variant and boundary | Journal after recovery | HTTP submit attempts | Provider admissions | Result |
| --- | --- | ---: | ---: | --- |
| A, commit before enqueue, client retry | Initiation | 0 | 0 | Original pending response returned. Still pending after two pg-boss reconciliation runs |
| A, commit before enqueue, Ops redrive | Initiation | 1 | 1 | One manual redrive allowed the baseline job to publish after restart |
| B, before commit | None | 0 | 0 | No transfer persisted |
| B, commit before send, client retry | Initiation and settlement | 1 | 1 | Settled. Provider admission 264 ms after readiness |
| B, commit before send, silent client | Initiation and settlement | 1 | 1 | Settled. Provider admission 256 ms after readiness |
| B, claim before provider admission | Initiation and settlement | 2 | 1 | Settled after restart and lease expiry. Admission 24.414 s after readiness |
| B, provider admitted before response, dedup | Initiation and settlement | 2 | 1 | Settled using the stable reference. First admission preceded restart |
| B, provider admitted before response, no dedup | Initiation and settlement | 1 | 1 | Settled using lookup after restart. First admission preceded restart |
| B, inbox stored before journal application | Initiation and settlement | 1 | 1 | The recovered worker applied the durable observation after the process stopped |
| B, provider admitted before response, no dedup and query hidden | Initiation | 1 | 1 | Dispatch entered REVIEW 112.108 s after restart readiness and reconciliation opened an Ops case for the 4,000 USD minor-unit exposure |

The latest silent-client replay also imported the independent rail statement for the recovered reference. The reconciliation decision was MATCHED, and the completed period had coverage, one match, zero unresolved decisions and a CLOSED_CLEAR report. The recorded healthy-to-admission time in that run was 322 ms. Its summary and timeline are in the evidence directory at `replay/integrity_close_222839/`.

The hidden-query replay logged one pending journal, one acceptance and one OPEN case. Its timeline contains the provider-side evidence before the crash and the application evidence after the verification deadline. See `replay/integrity_no_dedup_review_223306/`.

The TLC model explored 1,818 distinct states with dedup and 646 without dedup. It separately detects a missing outbox and duplicate ledger effects under the provided mutation configurations. The proof concerns the finite model.

In the PostgreSQL mutation drill, a control transfer recovered and settled. A deferred fixture trigger then omitted the outbox in a fresh database. The oracle stopped at the visible commit with a single 4,000-unit initiation and zero dispatches. A separate fixture wrote two balanced initiation journals. The oracle detected both journals and the additional debit, with a resulting balance of 242,000 instead of 246,000 minor units. Both negative controls failed at the intended assertion before any HTTP submission. See `mutations-1212110832/mutation-summary.json` and each cohort's `oracle.log`.

With fast-check 3.23.2, seed 20261211 sampled five distinct schedules in seven trials. Seed 20261228 added the missing claim-before-admission and deduplicated lost-ACK schedules in two trials. All nine passed on fresh PostgreSQL databases. The pre-commit stop left zero provider admissions. All eight committed transfers settled with one admission each. Both additional schedules made two submit attempts. The generator selects one of seven fixed crash boundaries per run. This checks the transfer oracle across these schedules and does not explore arbitrary sequences of merchant or settlement events.

## Ops browser check

Two searches in headless Chrome used a signed operator session and the real Next and Nest routes. Both payments were PENDING_EXTERNAL. READY showed “Chờ gửi lần đầu” after 710 ms and UNKNOWN showed “Xác minh đối tác đã nhận lệnh” after 421 ms. Each search used one submit and no manual money action. The probe checked that 101 USD minor units rendered as 1,01 USD. The timings span the search click through the visible recommendation and amount, excluding human interpretation time. The evidence files are `ops-dispatch-timeline.json`, `ops-timeline-1.png` and `ops-timeline-2.png`.

## Load pilot

The k6 `constant-arrival-rate` experiment scheduled 10 iterations per second for 15 seconds on one hot USD source account. These short A and B runs used the same synthetic HTTP rail and an empty PostgreSQL fixture per variant. Request-to-commit timings come from the harness after the transaction promise resolves. The 90-second drain deadline is measured separately.

| Variant | Committed | Admissions before deadline | Request-to-commit p95 | Request-to-commit p99 | Drain |
| --- | ---: | ---: | ---: | ---: | --- |
| A | 149 | 52 | 540.7 ms | 728.7 ms | 97 remained when the deadline elapsed |
| B | 151 | 151 | 149.9 ms | 270.1 ms | Complete by the first post-load observation |

At 10/s the baseline accumulated a backlog. The subsequent calibration at 0.5/s drained 17 of 17 on both variants. At 1/s A settled 22 of 33 and B settled 34 of 34 before the calibration deadline. The five-pair design used 75% of the lower demonstrated 0.5/s rate.

## Five alternating pairs

The frozen design scheduled three requests every eight seconds, 16 seconds of warmup, 64 seconds of measurement and 20 seconds of drain. The host interrupted the first attempt at pair 3. Its partial artifacts remain under `3/A`. The completed replacement used a fresh database and is identified by `3/A.selection`. The audit matched the recorded source fingerprints per variant and the recorded Node, PostgreSQL and CPU metadata. Background host activity varied across sessions.

| Pair | Order | Measured A / B | Commit p99 B ÷ A |
| --- | --- | ---: | ---: |
| 1 | A then B | 24 / 25 | 4.66 |
| 2 | B then A | 24 / 25 | 1.83 |
| 3 | A then B | 25 / 25 | 0.54 |
| 4 | B then A | 25 / 25 | 1.79 |
| 5 | A then B | 25 / 24 | 4.26 |

A pooled 123 measured commits with p95 of 74.017 ms and p99 of 136.304 ms. B pooled 124 with p95 of 97.981 ms and p99 of 357.752 ms. Both recorded zero dropped iterations, rejected responses and transfers pending at the deadline. The original relative gate failed in four pairs. Each per-arm nearest-rank p99 was the maximum, so the comparative latency evidence remains inconclusive. The runner now checks sample size at the same per-pair scope as the gate. The historical audit retains the original pooled sufficiency rule for reproducing its result.

To audit the stored summaries, selection records, timing JSONL and k6 metrics, run `node --import tsx scripts/payment-integrity/summarize-load-pairs.ts <evidence>/phase7/pairs-1211223943`. The original report and offline audit are retained alongside the calibration and design. These measurements cover a small local sample of the proposed 100,000 normal intents.

## Crashes during open-arrival traffic

Each run selected one intent in addition to three background arrivals every eight seconds. All five selected intents reached the barrier and received an HTTP 503 on the interrupted request. The runner checked the committed journal independently. Background traffic continued during restart. No iterations dropped. Every committed background transfer settled within the 45-second drain budget, with zero duplicate admissions or settlements lacking provider evidence. Rejected requests are counted separately. The shared host also ran validation tasks during some fault runs.

| Variant and boundary | Selected sends / admissions | Selected outcome | Background offered / rejected / settled |
| --- | ---: | --- | ---: |
| A commit before submit | 0 / 0 | Pending after a reconciliation scan and 80.111 s of observation | 42 / 2 / 40 |
| B commit before submit | 1 / 1 | Admission 446 ms after readiness, settled by the 651 ms observation | 42 / 2 / 40 |
| B lost ACK with dedup | 2 / 1 | Settled by 23.153 s after readiness | 34 / 5 / 29 |
| B lost ACK without dedup | 1 / 1 | Settled by 24.430 s via lookup | 34 / 4 / 30 |
| B lost ACK without dedup, lookup hidden | 1 / 1 | Automatic REVIEW, then Ops reconciliation opened one case by 110.394 s | 64 / 6 / 58 |

The first three completed runs have suffix `1212110908` under `phase7`. The last two use `1212114035`. The interrupted no-dedup attempt has no final summary and is excluded. The commit-before-send recovery fractions are A 0/1 and B 1/1. The lost-ACK rows use time to observation because admission preceded restart. One selected intent per row gives no meaningful recovery percentile or estimate for a population of 100 faults per class. The hidden lookup required a case and remains outside the settled count.

## Profile and mixed traffic

The separate 32-second profile runs at 3 arrivals every 8 seconds committed and settled 12 transfers per variant with zero dropped iterations or rejected requests. Each recorded 17 PostgreSQL samples, 16 usable CPU snapshots and one final process sampling error. No sample saw a blocked backend and both databases reported zero deadlocks. Cluster WAL grew by 1,117,921 bytes for A and 601,802 for B. Other fixture activity shared the cluster. These deltas cannot be attributed to one payment path. The observer query includes network and pool time and does not isolate the application pool wait.

During a separate 32-second B run, 13 transfers settled, 13 captures and 8 refunds completed, and the provider recorded 22 merchant admissions including setup. No iterations dropped and no requests were rejected. Concurrent statement import took 42.46 ms and close took 92.97 ms. The covered statement matched one receipt for 98,000 VND with zero unresolved rows. This was a targeted close of the fixture payment. It does not certify settlement of all concurrent orders. See `phase7/integrity_b_mixed_1212110908` and the two `profile_1212110908` directories.

## Incremental and full reconciliation

The two PostgreSQL clones used the same 500-row USD period, cutoff, statement, initial decisions and rule version. Each of 30 alternating pairs changed two source keys with offsetting differences. The runner confirmed matching decision and case digests after each pair. Both final closes reported 440 matches, 60 unresolved cases, 420 USD minor units of exposure, full coverage and INCOMPLETE. There were zero false clears and zero failed runs.

| Source commit confirmation to first SQL observation of both cases | Median | p95 |
| --- | ---: | ---: |
| Full period | 403.694 ms | 508.505 ms |
| Incremental | 99.224 ms | 132.050 ms |

The observed p95 fell by 74.03% in this fixture. The runner issued the HTTP reconciliation request immediately after the synthetic source write and polled every 10 ms. This measures an upper bound on visibility in a warm period. It excludes scheduler delay, adapter latency and concurrent traffic. Raw observations and the configuration are under `recon-bench-1212110832`.

## Restore exercise

A PostgreSQL logical backup and restore of the silent-client candidate fixture took 2.913 s locally. The SHA-256 inventory matched for all inspected tables.

The separate PostgreSQL 17.12 physical backup and WAL drill recovered to `payment_verified` at LSN `0/E2FF68`. SHA-256 inventories matched across 21 tables including journal, postings, balance and statement projections, settlement runs, decision versions, cases and close reports. The recovery target preceded the simulated incident by 12.528 s. Database readiness took 1.271 s and the evidence check finished 17.237 s after the incident.

One transfer existed at the provider beyond the restored database history. A complete statement produced an OPEN MISSING_LEDGER case for 4,000 USD minor units and an INCOMPLETE report with coverage. A second transfer had a restored READY dispatch but already had an external acceptance. Replaying its signed evidence twice settled it exactly once. Four restored jobs drained in 8.206 s including application startup. Four concurrent arrivals and the backlog all settled in 8.787 s. Each of the 12 inspected provider references had one attempt and one admission. Evidence is under `phase8/pitr-1212110201`.

## Cutover and rollback

In `phase8/cutover-1212110201`, a legacy job was active when the provider admitted the payment. The runner stopped the old sender and fenced the active fixture job before starting the candidate. The historical SUBMITTED event retained its uncertain classification, with a single provider attempt and no inferred ACK. During read rollback the legacy ingress returned HTTP 503 to a new write, and the queued candidate payment stayed READY. Resuming the candidate settled it once. The process timeline and the two sets of journal and admission evidence are under the same run directory.

## Reproduction from the source patch

A clean local clone at `b1fff1a3eeb13f6b14fad7d23608afbf503ad6be` applied `source-1212113258/B-source.patch` with Git's index check. The resulting Git tree was `31814df1b432dba8881fafbdc97f62e2fa81b4c6`. This snapshot predates the final verification notes. It used the existing dependency installation and generated Prisma client. Each test used a fresh database.

Both silent-client recovery and deduplicated lost ACK settled with one provider admission. The mixed run settled 13 transfers, captured 12 payments, completed eight refunds and matched a statement with no unresolved rows. No iteration dropped. The separate WAL restore at LSN `0/E28630` matched all 21 inventory tables. The 100,000 VND capture and 2,000 VND fee closed clear at 98,000 VND net. The provider-ahead period opened one missing-ledger case and stayed INCOMPLETE. See `integrity_rebuilt_1133_*` and `phase8/pitr-rebuilt-1133`.

## Evidence and remaining gates

The commands and oracles are under [scripts/payment-integrity](../../scripts/payment-integrity/). The runnable fixture and cutover instructions are in the [runbook](../11-operations/payment-integrity-runbook.md). The full acceptance criteria are in the [release plan](../02_planning/2026-12-11-ledger-payment-integrity-end-to-end.md).

| Phase | Verified surface | Open release requirement |
| --- | --- | --- |
| 0 | Original pending response after a visible commit, reproducible baseline patch, separate profiles and frozen five-pair design | Shared host limits attribution of CPU and WAL |
| 1 | Rail capability and accounting matrix with exact money assertions | Evidence from an authorized MoMo sandbox where available |
| 2 | Candidate outbox, quiet-client replay, lease expiry, provider admission on a stable reference and timed Ops handoff | Fault cohort at publication load |
| 3 | Separate provider acceptance ledger, capture, concurrent refunds, fee receipt and payout integration tests | Authorized sandbox parity and production provider settlement |
| 4 | Three-source matcher, revisions, cutoff, offsetting-line regression and 30 paired full/incremental runs | Results bounded to one warm 500-row period |
| 5 | Protected Ops APIs, distinct next steps, lease race, two-person approvals and case reopen | Representative operator time study |
| 6 | Real-process barriers, nine seeded trials, exact transfer oracle, finite TLC and real negative controls | Generator covers fixed transfer schedules only |
| 7 | Open-arrival k6 pilot, five alternating pairs and raw timing audit | Profile, fault cohorts, mixed load and repeat latency measurement |
| 8 | Additive migrations, shadow classifier, exclusive sender handoff, read rollback, provider-ahead WAL recovery, concurrent arrivals and clean source replay | Independent host and fresh dependency installation |
