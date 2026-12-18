import {
  getReservationSystem,
  getRoomKind,
  getUpcomingSchedules,
  resolveRoomKindRule,
  type CycleMoment,
  type InstitutionDetail,
} from "@shisetsu-viewer/shared";
import { formatISO } from "date-fns";

import { useToday } from "../../hooks/useToday";
import { formatMonthDate } from "../../utils/format";
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from "../Table";

import styles from "./ReservationCycle.module.css";

const UPCOMING_MONTHS = 3;

const formatMoment = ({ date, time }: CycleMoment) =>
  time ? `${formatMonthDate(date)} ${time}` : formatMonthDate(date);

const formatUsageMonth = (usageMonth: string) => {
  const [year, month] = usageMonth.split("-").map(Number);
  return `${year}年${month}月`;
};

const formatCheckedAt = (date: string) => date.replaceAll("-", "/");

const HEADERS = ["利用月", "状況", "抽選申込", "抽選結果", "先着開始"];

export const ReservationCycle = ({
  institution,
}: {
  institution: Pick<InstitutionDetail, "reservation_system" | "hall">;
}) => {
  const today = useToday();
  const system = institution.reservation_system
    ? getReservationSystem(institution.reservation_system)
    : undefined;
  const cycle = resolveRoomKindRule(system?.reservationCycle, getRoomKind(institution));
  if (!cycle) return null;

  const schedules = getUpcomingSchedules(
    cycle,
    formatISO(today, { representation: "date" }),
    UPCOMING_MONTHS
  );

  return (
    <section aria-labelledby="reservation-cycle" className={styles["section"]}>
      <h3 className={styles["heading"]} id="reservation-cycle">
        予約の日程
      </h3>
      <TableContainer>
        <Table>
          <TableHead>
            <TableRow>
              {HEADERS.map((header) => (
                <TableCell key={header} size="small" variant="head">
                  {header}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {schedules.map((schedule) => (
              <TableRow key={schedule.usageMonth}>
                <TableCell className={styles["cell"]} size="small">
                  {formatUsageMonth(schedule.usageMonth)}
                </TableCell>
                <TableCell className={styles["cell"]} size="small">
                  {schedule.phase}
                </TableCell>
                <TableCell className={styles["cell"]} size="small">
                  {schedule.lottery
                    ? `${formatMoment(schedule.lottery.start)}〜${formatMoment(schedule.lottery.end)}`
                    : "なし"}
                </TableCell>
                <TableCell className={styles["cell"]} size="small">
                  {schedule.lottery ? formatMoment(schedule.lottery.result) : "なし"}
                </TableCell>
                <TableCell className={styles["cell"]} size="small">
                  {formatMoment(schedule.firstComeStart)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <p className={styles["caption"]}>
        {cycle.note && `${cycle.note}。`}
        <a href={cycle.sourceUrl} rel="noreferrer" target="_blank">
          公式の案内
        </a>
        （{formatCheckedAt(cycle.checkedAt)} 確認）
      </p>
    </section>
  );
};
