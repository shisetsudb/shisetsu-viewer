---- MODULE MC ----
EXTENDS DailyWriteBudget

CONSTANTS a1, a2, b

MCSystemOf == [s \in Shards |-> IF s = b THEN "y" ELSE "x"]
====
