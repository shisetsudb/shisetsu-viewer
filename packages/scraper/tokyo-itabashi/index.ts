import { defineScraper } from "../common/defineScraper.ts";
import { pagesForHorizon } from "../common/horizon.ts";
import type { Division, Status } from "../common/types.ts";
import { eshisetsuHooks, type EshisetsuTarget } from "../engines/eshisetsu.ts";

// 午前・午後・夜間に寄せるのは「午前空き」等の検索に載せるため。実時刻が違う部屋は施設 JSON の division_labels で出す
export const DIVISION_MAP: Record<string, Division> = {
  "": "RESERVATION_DIVISION_INVALID",
  "09:00-12:00": "RESERVATION_DIVISION_MORNING",
  "13:00-17:00": "RESERVATION_DIVISION_AFTERNOON",
  "13:00-16:30": "RESERVATION_DIVISION_AFTERNOON",
  "12:30-16:30": "RESERVATION_DIVISION_AFTERNOON",
  "18:00-21:30": "RESERVATION_DIVISION_EVENING",
  "17:30-21:30": "RESERVATION_DIVISION_EVENING",
  "17:00-21:30": "RESERVATION_DIVISION_EVENING",
  "09:00-11:30": "RESERVATION_DIVISION_MORNING",
  "12:00-14:00": "RESERVATION_DIVISION_AFTERNOON_ONE",
  "14:30-16:30": "RESERVATION_DIVISION_AFTERNOON_TWO",
  "17:00-19:00": "RESERVATION_DIVISION_EVENING_ONE",
  "19:30-21:30": "RESERVATION_DIVISION_EVENING_TWO",
};

// 「施設を利用できません」は先着受付の対象外（抽選中・受付期間の前後）で、空きではない
export const STATUS_MAP: Record<string, Status> = {
  "": "RESERVATION_STATUS_INVALID",
  空いています: "RESERVATION_STATUS_VACANT",
  予約済みです: "RESERVATION_STATUS_STATUS_1",
  休館日です: "RESERVATION_STATUS_STATUS_2",
  施設を利用できません: "RESERVATION_STATUS_STATUS_3",
};

const START_OFFSET_DAYS = 1;
// 地域センター系は 2 ヶ月先の月末まで、ホール系は 12 ヶ月先の月末まで受け付ける
const SHORT = 2;
const LONG = 12;

interface Room {
  /** カレンダー上の部屋名（定員つき） */
  name: string;
  key: string;
  /** 建物 JSON の system_name */
  facilityName: string;
}

interface ItabashiTarget extends EshisetsuTarget {
  label: string;
  rooms: Room[];
}

function target(
  label: string,
  typeCode: string,
  locationCode: string,
  monthsAhead: number,
  rooms: Room[]
): ItabashiTarget {
  return {
    label,
    typeCode,
    locationCode,
    monthsAhead,
    rooms,
    roomKeys: [...new Set(rooms.map((r) => r.key))],
    roomNames: rooms.map((r) => r.name),
  };
}

const targets: ItabashiTarget[] = [
  target("地域センター", "001", "131199_001_01_001", SHORT, [
    {
      name: "板橋地域センター音楽練習室（４０名）",
      key: "001_01_04_01",
      facilityName: "板橋地域センター",
    },
    {
      name: "熊野地域センター音楽練習室（１２名）",
      key: "001_01_09_01",
      facilityName: "熊野地域センター",
    },
    {
      name: "仲町地域センター音楽練習室（５０名）",
      key: "001_01_20_01",
      facilityName: "仲町地域センター",
    },
    { name: "向原ホール音楽練習室（７名）", key: "001_01_31_01", facilityName: "向原ホール" },
    {
      name: "志村コミュホール音楽練習室（２０名）",
      key: "001_01_48_01",
      facilityName: "志村コミュニティホール",
    },
    {
      name: "中台地域センター音楽練習室（１３名）",
      key: "001_01_53_01",
      facilityName: "中台地域センター",
    },
    {
      name: "蓮根地域センター＿音楽練習室（５０名）",
      key: "001_01_57_01",
      facilityName: "蓮根地域センター",
    },
    { name: "前野ホール音楽練習室（１５名）", key: "001_01_75_01", facilityName: "前野ホール" },
    {
      name: "桜川地域センター音楽練習室（２５名）",
      key: "001_01_80_01",
      facilityName: "桜川地域センター",
    },
    { name: "きたのホール音楽練習室（１０名）", key: "001_01_94_01", facilityName: "きたのホール" },
  ]),
  target("集会所", "001", "131199_002_01_001", SHORT, [
    { name: "仲宿集会所＿音楽練習室（７名）", key: "002_01_B2_01", facilityName: "仲宿集会所" },
  ]),
  target("成増生涯学習センター", "003", "131199_010_02_003", SHORT, [
    { name: "音楽練習室－１（１５名）", key: "010_02_71_01", facilityName: "成増生涯学習センター" },
    { name: "音楽練習室－２（１０名）", key: "010_02_72_01", facilityName: "成増生涯学習センター" },
  ]),
  // 半面（008_01_11_02）はカレンダー上ではホールＡ・ホールＢの 2 行になる
  target("グリーンカレッジホール", "012", "131199_008_01_012", SHORT, [
    { name: "ホール全面（２６０名）", key: "008_01_11_01", facilityName: "グリーンカレッジホール" },
    { name: "ホールＡ（１３０名）", key: "008_01_11_02", facilityName: "グリーンカレッジホール" },
    { name: "ホールＢ（１３０名）", key: "008_01_11_02", facilityName: "グリーンカレッジホール" },
  ]),
  target("成増アクトホール", "001", "131199_001_02_001", LONG, [
    {
      name: "成増アクトホール　ホール（４７２名）",
      key: "001_02_01_01",
      facilityName: "成増アクトホール",
    },
  ]),
  target("高島平区民館", "001", "131199_001_04_001", LONG, [
    { name: "高島平区民館　ホール（５００名）", key: "001_04_01_01", facilityName: "高島平区民館" },
  ]),
  target("文化会館", "002", "131199_003_01_002", LONG, [
    { name: "大ホール（１２６３名）", key: "003_01_01_01", facilityName: "文化会館" },
    { name: "小ホール（３０６名）", key: "003_01_11_01", facilityName: "文化会館" },
    { name: "リハーサル室（４０名）", key: "003_01_51_01", facilityName: "文化会館" },
    { name: "第１練習室（１５名）", key: "003_01_61_01", facilityName: "文化会館" },
    { name: "第２練習室（３０名）", key: "003_01_62_01", facilityName: "文化会館" },
    { name: "第３練習室（９名）", key: "003_01_63_01", facilityName: "文化会館" },
  ]),
  target("グリーンホール", "002", "131199_003_02_002", LONG, [
    { name: "１階ホール（３００名）", key: "003_02_01_01", facilityName: "グリーンホール" },
    { name: "２階ホール（２５０名）", key: "003_02_02_01", facilityName: "グリーンホール" },
  ]),
];

export const scraper = defineScraper({
  municipality: "tokyo-itabashi",
  targets,
  horizon: (t) =>
    pagesForHorizon({
      startOffsetDays: START_OFFSET_DAYS,
      monthsAhead: t.monthsAhead,
      unit: "month",
    }),
  facility: (t) => t.label,
  context: (t) => ({ roomName: t.roomNames.join("・") }),
  outputs: (data, t) =>
    t.rooms.map((room) => ({
      fileName: `${room.facilityName}-${room.name}`,
      facilityName: room.facilityName,
      data: data.filter((d) => d.room_name === room.name),
    })),
  ...eshisetsuHooks({
    baseUrl: "https://www.itabashi-shisetsu-yoyaku.jp/eshisetsu/",
    divisionMap: DIVISION_MAP,
    statusMap: STATUS_MAP,
    startOffsetDays: START_OFFSET_DAYS,
    outOfPeriodStatus: "施設を利用できません",
  }),
});
