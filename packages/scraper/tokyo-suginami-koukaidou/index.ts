import { defineScraper } from "../common/defineScraper.ts";
import { pagesForHorizon } from "../common/horizon.ts";
import type { Division, Status } from "../common/types.ts";
import { pKashikanHooks, type PKashikanTarget } from "../engines/pKashikan.ts";

export const DIVISION_MAP: Record<string, Division> = {
  "": "RESERVATION_DIVISION_INVALID",
  "9:00-12:00": "RESERVATION_DIVISION_MORNING",
  "13:00-17:00": "RESERVATION_DIVISION_AFTERNOON",
  "18:00-22:00": "RESERVATION_DIVISION_EVENING",
  "9:00-10:00": "RESERVATION_DIVISION_DIVISION_1",
  "10:00-11:00": "RESERVATION_DIVISION_DIVISION_2",
  "11:00-12:00": "RESERVATION_DIVISION_DIVISION_3",
  "12:00-13:00": "RESERVATION_DIVISION_DIVISION_4",
  "13:00-14:00": "RESERVATION_DIVISION_DIVISION_5",
  "14:00-15:00": "RESERVATION_DIVISION_DIVISION_6",
  "15:00-16:00": "RESERVATION_DIVISION_DIVISION_7",
  "16:00-17:00": "RESERVATION_DIVISION_DIVISION_8",
  "17:00-18:00": "RESERVATION_DIVISION_DIVISION_9",
  "18:00-19:00": "RESERVATION_DIVISION_DIVISION_10",
  "19:00-20:00": "RESERVATION_DIVISION_DIVISION_11",
  "20:00-21:00": "RESERVATION_DIVISION_DIVISION_12",
  "21:00-22:00": "RESERVATION_DIVISION_DIVISION_13",
};

// ● は凡例で「空き」（○ との違いは Web 予約の受付中かどうか）
export const STATUS_MAP: Record<string, Status> = {
  "": "RESERVATION_STATUS_INVALID",
  "○": "RESERVATION_STATUS_VACANT",
  "●": "RESERVATION_STATUS_VACANT",
  "×": "RESERVATION_STATUS_STATUS_1",
  "-": "RESERVATION_STATUS_STATUS_2",
  抽選締切: "RESERVATION_STATUS_STATUS_3",
  休館: "RESERVATION_STATUS_STATUS_4",
  保守: "RESERVATION_STATUS_STATUS_5",
  下見会: "RESERVATION_STATUS_STATUS_6",
  プロセ設置: "RESERVATION_STATUS_STATUS_7",
};

const START_OFFSET_DAYS = 1;

const HALL_KOMAS = ["9:00-12:00", "13:00-17:00", "18:00-22:00"];
const STUDIO_KOMAS = [
  "9:00-10:00",
  "10:00-11:00",
  "11:00-12:00",
  "12:00-13:00",
  "13:00-14:00",
  "14:00-15:00",
  "15:00-16:00",
  "16:00-17:00",
  "17:00-18:00",
  "18:00-19:00",
  "19:00-20:00",
  "20:00-21:00",
  "21:00-22:00",
];

interface KoukaidouTarget extends PKashikanTarget {
  monthsAhead: number;
}

function studio(roomName: string): KoukaidouTarget {
  return { facilityName: "杉並公会堂", roomName, komas: STUDIO_KOMAS, monthsAhead: 4 };
}

// monthsAhead は Web に空きが出ている範囲の月末（2026-12 実測）
const targets: KoukaidouTarget[] = [
  { facilityName: "杉並公会堂", roomName: "大ホール", komas: HALL_KOMAS, monthsAhead: 15 },
  { facilityName: "杉並公会堂", roomName: "小ホール", komas: HALL_KOMAS, monthsAhead: 14 },
  { facilityName: "杉並公会堂", roomName: "グランサロン", komas: HALL_KOMAS, monthsAhead: 9 },
  studio("スタジオA"),
  studio("スタジオB"),
  studio("スタジオC"),
  studio("スタジオD"),
  studio("スタジオE"),
];

export const scraper = defineScraper({
  municipality: "tokyo-suginami-koukaidou",
  targets,
  horizon: (t) =>
    pagesForHorizon({
      startOffsetDays: START_OFFSET_DAYS,
      monthsAhead: t.monthsAhead,
      unit: "day",
    }),
  facility: (t) => t.facilityName,
  title: (t) => `${t.facilityName} ${t.roomName}`,
  context: (t) => ({ roomName: t.roomName, komas: t.komas }),
  outputs: (data, t) => [
    { fileName: `${t.facilityName}-${t.roomName}`, facilityName: t.facilityName, data },
  ],
  ...pKashikanHooks({
    baseUrl: "https://k3.p-kashikan.jp/suginamikoukaidou/",
    divisionMap: DIVISION_MAP,
    statusMap: STATUS_MAP,
    startOffsetDays: START_OFFSET_DAYS,
    spacerWidth: "49px",
    selectBuilding: false,
  }),
});
