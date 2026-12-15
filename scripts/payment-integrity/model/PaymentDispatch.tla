------------------------- MODULE PaymentDispatch -------------------------
EXTENDS Naturals

CONSTANT Dedup, MaxLease, SkipOutbox, DuplicateJournal
Workers == {1, 2}
Phases == {"ABSENT", "READY", "SENDING", "VERIFY", "DONE", "CASE"}
Terminal == {"DONE", "CASE"}
VARIABLES journals, phase, version, owner, claims, inFlight, responses,
          providerEffects, visible, inbox, ledgerEffects, writer

vars == <<journals, phase, version, owner, claims, inFlight, responses,
          providerEffects, visible, inbox, ledgerEffects, writer>>

Init ==
  /\ journals = 0 /\ phase = "ABSENT"
  /\ version = 0 /\ owner = 0 /\ writer = 0
  /\ claims = [w \in Workers |-> 0]
  /\ inFlight = [w \in Workers |-> 0]
  /\ responses = [w \in Workers |-> 0]
  /\ providerEffects = 0 /\ visible = FALSE /\ inbox = FALSE /\ ledgerEffects = 0

Commit ==
  /\ journals = 0
  /\ journals' = IF DuplicateJournal THEN 2 ELSE 1
  /\ phase' = IF SkipOutbox THEN "ABSENT" ELSE "READY"
  /\ UNCHANGED <<version, owner, claims, inFlight, responses, providerEffects,
                 visible, inbox, ledgerEffects, writer>>

Claim(w) ==
  /\ phase \in {"READY", "VERIFY"} /\ owner = 0 /\ version < MaxLease
  /\ owner' = w /\ version' = version + 1
  /\ claims' = [claims EXCEPT ![w] = version']
  /\ phase' = IF phase = "READY" THEN "SENDING" ELSE "VERIFY"
  /\ inFlight' = IF phase = "READY" THEN [inFlight EXCEPT ![w] = version'] ELSE inFlight
  /\ writer' = 0
  /\ UNCHANGED <<journals, responses, providerEffects, visible, inbox, ledgerEffects>>

Expire ==
  /\ owner # 0 /\ phase \in {"SENDING", "VERIFY"}
  /\ owner' = 0 /\ phase' = "VERIFY"
  /\ UNCHANGED <<journals, version, claims, inFlight, responses, providerEffects,
                 visible, inbox, ledgerEffects, writer>>

Accept(w) ==
  /\ inFlight[w] > 0
  /\ inFlight' = [inFlight EXCEPT ![w] = 0]
  /\ responses' = [responses EXCEPT ![w] = inFlight[w]]
  /\ providerEffects' = IF Dedup /\ providerEffects > 0 THEN providerEffects ELSE providerEffects + 1
  /\ UNCHANGED <<journals, phase, version, owner, claims, visible, inbox, ledgerEffects, writer>>

LoseResponse(w) ==
  /\ responses[w] > 0
  /\ responses' = [responses EXCEPT ![w] = 0]
  /\ UNCHANGED <<journals, phase, version, owner, claims, inFlight, providerEffects,
                 visible, inbox, ledgerEffects, writer>>

ShowAcceptance ==
  /\ providerEffects > 0 /\ ~visible /\ visible' = TRUE
  /\ UNCHANGED <<journals, phase, version, owner, claims, inFlight, responses,
                 providerEffects, inbox, ledgerEffects, writer>>

Observe(w) ==
  /\ ~inbox
  /\ responses[w] > 0 \/ (phase = "VERIFY" /\ owner = w /\ visible)
  /\ inbox' = TRUE
  /\ UNCHANGED <<journals, phase, version, owner, claims, inFlight, responses,
                 providerEffects, visible, ledgerEffects, writer>>

Retry(w) ==
  /\ Dedup /\ phase = "VERIFY" /\ owner = w /\ ~visible /\ version < MaxLease
  /\ inFlight[w] = 0
  /\ inFlight' = [inFlight EXCEPT ![w] = claims[w]]
  /\ phase' = "SENDING"
  /\ UNCHANGED <<journals, version, owner, claims, responses, providerEffects,
                 visible, inbox, ledgerEffects, writer>>

Finish(w) ==
  /\ phase \in {"SENDING", "VERIFY"} /\ owner = w /\ inbox
  /\ claims[w] = version /\ writer' = claims[w]
  /\ phase' = "DONE" /\ owner' = 0
  /\ UNCHANGED <<journals, version, claims, inFlight, responses, providerEffects,
                 visible, inbox, ledgerEffects>>

Case ==
  /\ phase = "VERIFY" /\ ~inbox /\ (owner # 0 \/ version = MaxLease)
  /\ phase' = "CASE" /\ owner' = 0
  /\ UNCHANGED <<journals, version, claims, inFlight, responses, providerEffects,
                 visible, inbox, ledgerEffects, writer>>

Resolve ==
  \/ Case
  \/ \E w \in Workers: Finish(w)
  \/ /\ phase = "VERIFY" /\ version = MaxLease /\ inbox
     /\ phase' = "DONE" /\ owner' = 0
     /\ UNCHANGED <<journals, version, claims, inFlight, responses,
                    providerEffects, visible, inbox, ledgerEffects, writer>>

Apply ==
  /\ inbox /\ ledgerEffects = 0 /\ ledgerEffects' = 1
  /\ UNCHANGED <<journals, phase, version, owner, claims, inFlight, responses,
                 providerEffects, visible, inbox, writer>>

ClaimSome == \E w \in Workers: Claim(w)
Next ==
  \/ Commit \/ ClaimSome \/ Expire \/ ShowAcceptance \/ Resolve \/ Apply
  \/ \E w \in Workers: Accept(w) \/ Observe(w) \/ LoseResponse(w) \/ Retry(w)

Spec == Init /\ [][Next]_vars /\ WF_vars(ClaimSome) /\ WF_vars(Expire)
             /\ WF_vars(Resolve) /\ WF_vars(Apply)

TypeOK ==
  /\ journals \in 0..2 /\ phase \in Phases /\ version \in 0..MaxLease
  /\ owner \in Workers \cup {0} /\ writer \in 0..MaxLease
  /\ claims \in [Workers -> 0..MaxLease] /\ inFlight \in [Workers -> 0..MaxLease]
  /\ responses \in [Workers -> 0..MaxLease] /\ providerEffects \in Nat
  /\ visible \in BOOLEAN /\ inbox \in BOOLEAN /\ ledgerEffects \in 0..1
AtomicCommit == (journals > 0) = (phase # "ABSENT")
OneInitiation == journals <= 1
NoUncommittedSend == journals = 0 => (providerEffects = 0 /\ \A w \in Workers: inFlight[w] = 0)
NoStaleWrites == writer = 0 \/ writer = version
NoDuplicateEffects == providerEffects <= 1 /\ ledgerEffects <= 1
EvidenceBeforeEffect == ledgerEffects > 0 => inbox /\ providerEffects > 0
EventuallyResolved == (journals > 0) ~> (phase \in Terminal)
EventuallyApplied == inbox ~> (ledgerEffects = 1)
=============================================================================
