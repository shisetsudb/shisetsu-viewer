---------------------------- MODULE DailyWriteBudget ----------------------------
EXTENDS Naturals, FiniteSets

CONSTANTS Shards, RunOf, Chunks, W, Budget, Limit, MaxDay

Days == 0..MaxDay
Runs == {RunOf[s] : s \in Shards}
NoDate == MaxDay + 1

VARIABLES day, billed, runRows, runDate, pc, left, pending

vars == <<day, billed, runRows, runDate, pc, left, pending>>

RECURSIVE SumRows(_, _)
SumRows(rs, d) ==
  IF rs = {} THEN 0
  ELSE LET r == CHOOSE x \in rs : TRUE
       IN (IF runDate[r] = d THEN runRows[r] ELSE 0) + SumRows(rs \ {r}, d)

TodayRowsWritten == SumRows(Runs, day)

Init ==
  /\ day = 0
  /\ billed = [d \in Days |-> 0]
  /\ runRows = [r \in Runs |-> 0]
  /\ runDate = [r \in Runs |-> NoDate]
  /\ pc = [s \in Shards |-> "idle"]
  /\ left = [s \in Shards |-> Chunks]
  /\ pending = [s \in Shards |-> 0]

CheckBudget(s) ==
  /\ pc[s] = "idle"
  /\ left[s] > 0
  /\ pc' = [pc EXCEPT ![s] = IF TodayRowsWritten > Budget THEN "deferred" ELSE "checked"]
  /\ UNCHANGED <<day, billed, runRows, runDate, left, pending>>

UpsertReservations(s) ==
  /\ pc[s] = "checked"
  /\ \E w \in 0..W :
       /\ billed' = [billed EXCEPT ![day] = @ + w]
       /\ pending' = [pending EXCEPT ![s] = w]
  /\ pc' = [pc EXCEPT ![s] = "wrote"]
  /\ UNCHANGED <<day, runRows, runDate, left>>

RecordScrapeRun(s) ==
  /\ pc[s] = "wrote"
  /\ LET r == RunOf[s] IN
       /\ runRows' = [runRows EXCEPT ![r] = @ + pending[s]]
       /\ runDate' = IF runDate[r] = NoDate THEN [runDate EXCEPT ![r] = day] ELSE runDate
  /\ pc' = [pc EXCEPT ![s] = "idle"]
  /\ left' = [left EXCEPT ![s] = @ - 1]
  /\ pending' = [pending EXCEPT ![s] = 0]
  /\ UNCHANGED <<day, billed>>

UtcMidnight ==
  /\ day < MaxDay
  /\ day' = day + 1
  /\ UNCHANGED <<billed, runRows, runDate, pc, left, pending>>

Next ==
  \/ \E s \in Shards : CheckBudget(s) \/ UpsertReservations(s) \/ RecordScrapeRun(s)
  \/ UtcMidnight

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ day \in Days
  /\ billed \in [Days -> Nat]
  /\ runDate \in [Runs -> Days \cup {NoDate}]
  /\ pc \in [Shards -> {"idle", "checked", "wrote", "deferred"}]

WithinFreeTier == \A d \in Days : billed[d] <= Limit

CountedOnTheDayBilled ==
  (\A s \in Shards : pc[s] # "wrote") => \A d \in Days : SumRows(Runs, d) = billed[d]
================================================================================
