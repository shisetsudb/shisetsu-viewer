import type { MaintenanceWindowJst, Weekday } from "@shisetsu-viewer/shared";

const WEEKDAYS: readonly Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const HOUR_MS = 60 * 60 * 1000;

export function isWithinMaintenanceWindow(
  windowJst: MaintenanceWindowJst,
  date: Date = new Date()
): boolean {
  const [start, end, weekday] = windowJst;
  const jst = new Date(date.getTime() + 9 * HOUR_MS);
  const hour = jst.getUTCHours();
  const crossesMidnight = start > end;
  const within = crossesMidnight ? hour >= start || hour < end : hour >= start && hour < end;
  if (!within || weekday === undefined) return within;

  const startedYesterday = crossesMidnight && hour < end;
  const startDay = (jst.getUTCDay() + (startedYesterday ? 6 : 0)) % 7;
  return WEEKDAYS[startDay] === weekday;
}
