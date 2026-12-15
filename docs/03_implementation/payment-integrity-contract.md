# Payment integrity contract

The actor, action and normalized request identify a transfer intent. The same actor and key with a different request return a conflict. A legacy replay checks the actor recorded in the original audit event. The dispatch key is the intent ID and command kind. The provider reference remains stable for a command. The provider event key is the provider and event ID. Ledger effects have their own unique keys.

| Evidence | Dispatch decision | Money decision |
| --- | --- | --- |
| Atomic commit with READY and no send marker | Persist a SUBMIT attempt before calling the rail | Keep the original journal |
| SENDING with expired lease | Claim a new lease and query the same reference | Keep funds pending |
| Negative query and valid dedup guarantee | Retry the same command within the provider admission deadline | Await verified outcome |
| Negative query without valid dedup | Query until the verification deadline and retain for Ops | Preserve the original journal |
| ACK | Query for the terminal result | No new journal |
| Matching authenticated terminal result | Persist the source observation and apply it in a second transaction | Post the applicable effect once |
| Conflicting event, wrong money or inconsistent terminal result | Preserve conflict evidence and classify it for reconciliation | Preserve existing journals |

| Rail | Query | Dedup | Compensation authority |
| --- | --- | --- | --- |
| Synthetic dedup v1 | Lookup may temporarily return NOT_FOUND | 24 hours from acceptance with an admission deadline tied to the first durable send marker | Authenticated matching REJECTED |
| Synthetic no-dedup v1 | Same query semantics | Absent | Same rejection evidence |
| Legacy local adapters | Terminal emulation requires ACK | No retry of an uncertain send | Configured simulator rejection |
| Historical unknown | Uses the existing reference and actual rail capability | Missing history gives no dedup window | Verified rail rejection where obtainable |

The synthetic provider stores its own acceptances, separate from API and database state. HTTP attempts, provider admissions, source observations and journals form separate records. Synthetic callbacks check HMAC-SHA-256 over the canonical validated event. Compatibility callbacks validate their configured shared secret. Merchant MoMo status classifications use public-document fixtures. The live rail in this repository uses the synthetic contract. Sandbox results require a provisioned merchant account.

## Accounting matrix

| Effect | Debit | Credit | Effective timestamp |
| --- | --- | --- | --- |
| Interbank initiation | Customer, gross | Transfer clearing, gross | Local instruction |
| Interbank terminal settlement | Transfer clearing, gross | External settlement, gross | Verified terminal result |
| Interbank rejection reversal | Transfer clearing, gross | Original customer, gross | Provider rejection or compatibility receipt time |
| Merchant capture | Provider receivable, gross | Merchant payable, gross | Verified capture |
| Merchant settlement receipt | Bank cash, net, plus platform fee expense | Provider receivable, gross | Matched statement |
| Merchant payout | Merchant payable, payout | Bank cash, payout | Verified payout |
| Merchant refund | Merchant payable before payout, merchant recovery receivable after payout | Bank cash, funded by the platform under the synthetic rail contract | Verified refund |

For a 100,000 VND capture with a 2,000 VND provider fee paid by the platform, receipt debits cash by 98,000 VND and fee expense by 2,000 VND and credits receivable by 100,000 VND. Merchant payable stays at 100,000 VND until payout or refund. Refund reservations share the order lock and count unresolved commands against the cap. Recording timestamps come from persisted rows. Settlement periods use the explicit half-open interval from start through cutoff.

Equal group totals with offsetting line errors yield separate mismatch decisions. Duplicate journals and wrong accounts, currencies or amounts fail the posting check even if the journal balances. Missing or partial statements keep the period incomplete. Holds record the case and approval IDs. Later revisions preserve history, reopen affected conclusions and invalidate stale approvals. Existing interest postings and historical journals retain their original records and projections.

## Mapping the dispatch model to the application

The finite model in `scripts/payment-integrity/model/PaymentDispatch.tla` covers one intent, two workers and at most three lease versions. The two configurations vary provider deduplication. The model treats the retry guarantee as valid for its bounded execution. The application checks the rail version and admission deadline at runtime.

| Model step | Observable application boundary |
| --- | --- |
| Commit | The transfer transaction writes its initiation, projections, local SUBMITTED event, dispatch row, audit and idempotency result. An independent connection verifies visibility before the crash. |
| Claim and Expire | PaymentDispatchService.claim locks eligible rows, increments leaseVersion and records a submit or query attempt. An expired send becomes an uncertain outcome. |
| Accept, LoseResponse and ShowAcceptance | The separate simulator records an admission before replying. Its response and its lookup visibility can be withheld independently. |
| Retry | PaymentDispatchService.beginRetry checks the current lease, acknowledgement state and prior query. The caller verifies the dedup window. |
| Observe and Apply | The rail service stores authenticated evidence first. The application transaction locks the business record and writes the effect, audit and observation processing marker. |
| Finish and Case | A lease-checked result advances the dispatcher. Unresolved evidence reaches REVIEW. A registered settlement period classifies an overdue exposure and creates a case. |

The liveness checks assume eligible work eventually runs, leases can expire, and resolution and inbox application have opportunities to progress. A case counts as an operational handoff. The model abstracts statement matching, account selection, timeouts and provider semantics. Separate HTTP, database and mutation tests check these boundaries.
