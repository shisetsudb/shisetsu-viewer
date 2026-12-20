---------------------------- MODULE DailyWriteBudget ----------------------------
EXTENDS Naturals, FiniteSets

CONSTANTS Shards, SystemOf, Chunks, W, Budget, Limit, MaxDay

Days == 0..MaxDay
Systems == {SystemOf[s] : s \in Shards}

VARIABLES day, billed, dailyWrites, pc, left, pending

vars == <<day, billed, dailyWrites, pc, left, pending>>

RECURSIVE SumRows(_, _)
SumRows(systems, d) ==
  IF systems = {} THEN 0
  ELSE LET r == CHOOSE x \in systems : TRUE
       IN dailyWrites[d, r] + SumRows(systems \ {r}, d)

TodayRowsWritten == SumRows(Systems, day)

Init ==
  /\ day = 0
  /\ billed = [d \in Days |-> 0]
  /\ dailyWrites = [d \in Days, r \in Systems |-> 0]
  /\ pc = [s \in Shards |-> "idle"]
  /\ left = [s \in Shards |-> Chunks]
  /\ pending = [s \in Shards |-> 0]

CheckBudget(s) ==
  /\ pc[s] = "idle"
  /\ left[s] > 0
  /\ pc' = [pc EXCEPT ![s] = IF TodayRowsWritten > Budget THEN "deferred" ELSE "checked"]
  /\ UNCHANGED <<day, billed, dailyWrites, left, pending>>

UpsertReservations(s) ==
  /\ pc[s] = "checked"
  /\ \E w \in 0..W :
       /\ billed' = [billed EXCEPT ![day] = @ + w]
       /\ pending' = [pending EXCEPT ![s] = w]
  /\ pc' = [pc EXCEPT ![s] = "wrote"]
  /\ UNCHANGED <<day, dailyWrites, left>>

RecordScrapeRun(s) ==
  /\ pc[s] = "wrote"
  /\ dailyWrites' = [dailyWrites EXCEPT ![day, SystemOf[s]] = @ + pending[s]]
  /\ pc' = [pc EXCEPT ![s] = "idle"]
  /\ left' = [left EXCEPT ![s] = @ - 1]
  /\ pending' = [pending EXCEPT ![s] = 0]
  /\ UNCHANGED <<day, billed>>

UtcMidnight ==
  /\ day < MaxDay
  /\ day' = day + 1
  /\ UNCHANGED <<billed, dailyWrites, pc, left, pending>>

Next ==
  \/ \E s \in Shards : CheckBudget(s) \/ UpsertReservations(s) \/ RecordScrapeRun(s)
  \/ UtcMidnight

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ day \in Days
  /\ billed \in [Days -> Nat]
  /\ dailyWrites \in [Days \X Systems -> Nat]
  /\ pc \in [Shards -> {"idle", "checked", "wrote", "deferred"}]

WithinFreeTier == \A d \in Days : billed[d] <= Limit

CountedOnTheDayBilled ==
  (\A s \in Shards : pc[s] # "wrote") => \A d \in Days : SumRows(Systems, d) = billed[d]
================================================================================
