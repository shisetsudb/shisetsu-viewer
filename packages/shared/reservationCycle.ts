import type { CycleDate, ReservationCycle } from "./registry.ts";

export interface CycleMoment {
  readonly date: string; // YYYY-MM-DD
  readonly time?: string;
}

export type CyclePhase = "受付前" | "抽選受付中" | "結果待ち" | "先着受付前" | "先着受付中";

export interface UsageMonthSchedule {
  readonly usageMonth: string; // YYYY-MM
  readonly lottery?: {
    readonly start: CycleMoment;
    readonly end: CycleMoment;
    readonly result: CycleMoment;
  };
  readonly firstComeStart: CycleMoment;
  readonly phase: CyclePhase;
}

const pad = (n: number) => String(n).padStart(2, "0");

const daysInMonth = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

export function resolveCycleDate(year: number, month: number, cycleDate: CycleDate): CycleMoment {
  const index = year * 12 + (month - 1) - cycleDate.monthsBefore;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  const last = daysInMonth(y, m);
  const day = cycleDate.exceptions?.find((e) => e.month === m)?.day ?? cycleDate.day;
  const d = day === "last" ? last : Math.min(day, last);
  const date = `${y}-${pad(m)}-${pad(d)}`;
  return cycleDate.time ? { date, time: cycleDate.time } : { date };
}

function phaseOf(
  today: string,
  lottery: UsageMonthSchedule["lottery"],
  firstComeStart: CycleMoment
): CyclePhase {
  if (lottery) {
    if (today < lottery.start.date) return "受付前";
    if (today <= lottery.end.date) return "抽選受付中";
    if (today < lottery.result.date) return "結果待ち";
  }
  return today < firstComeStart.date ? "先着受付前" : "先着受付中";
}

export function getUpcomingSchedules(
  cycle: ReservationCycle,
  today: string, // YYYY-MM-DD
  count: number
): UsageMonthSchedule[] {
  const [year, month] = today.split("-").map(Number) as [number, number];
  const schedules: UsageMonthSchedule[] = [];
  for (let offset = 0; schedules.length < count && offset < 36; offset++) {
    const index = year * 12 + (month - 1) + offset;
    const y = Math.floor(index / 12);
    const m = (index % 12) + 1;
    const firstComeStart = resolveCycleDate(y, m, cycle.firstComeStart);
    if (firstComeStart.date < today) continue;
    const lottery = cycle.lottery && {
      start: resolveCycleDate(y, m, cycle.lottery.start),
      end: resolveCycleDate(y, m, cycle.lottery.end),
      result: resolveCycleDate(y, m, cycle.lottery.result),
    };
    schedules.push({
      usageMonth: `${y}-${pad(m)}`,
      ...(lottery && { lottery }),
      firstComeStart,
      phase: phaseOf(today, lottery, firstComeStart),
    });
  }
  return schedules;
}
