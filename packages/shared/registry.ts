import type { VacancyBand } from "./apiTypes.ts";
import { FeeDivision, ReservationDivision, ReservationStatus } from "./types.ts";

export interface MunicipalityConfig {
  readonly key: string;
  readonly slug: string;
  readonly prefecture: string;
  readonly label: string;
  /** true = スクレイパーが存在しない */
  readonly reservationExcluded: boolean;
}

export const MUNICIPALITIES = {
  MUNICIPALITY_KOUTOU: {
    key: "MUNICIPALITY_KOUTOU",
    slug: "koutou",
    prefecture: "tokyo",
    label: "江東区",
    reservationExcluded: false,
  },
  MUNICIPALITY_BUNKYO: {
    key: "MUNICIPALITY_BUNKYO",
    slug: "bunkyo",
    prefecture: "tokyo",
    label: "文京区",
    reservationExcluded: false,
  },
  MUNICIPALITY_KITA: {
    key: "MUNICIPALITY_KITA",
    slug: "kita",
    prefecture: "tokyo",
    label: "北区",
    reservationExcluded: false,
  },
  MUNICIPALITY_TOSHIMA: {
    key: "MUNICIPALITY_TOSHIMA",
    slug: "toshima",
    prefecture: "tokyo",
    label: "豊島区",
    reservationExcluded: false,
  },
  MUNICIPALITY_EDOGAWA: {
    key: "MUNICIPALITY_EDOGAWA",
    slug: "edogawa",
    prefecture: "tokyo",
    label: "江戸川区",
    reservationExcluded: false,
  },
  MUNICIPALITY_ARAKAWA: {
    key: "MUNICIPALITY_ARAKAWA",
    slug: "arakawa",
    prefecture: "tokyo",
    label: "荒川区",
    reservationExcluded: false,
  },
  MUNICIPALITY_SUMIDA: {
    key: "MUNICIPALITY_SUMIDA",
    slug: "sumida",
    prefecture: "tokyo",
    label: "墨田区",
    reservationExcluded: false,
  },
  MUNICIPALITY_OTA: {
    key: "MUNICIPALITY_OTA",
    slug: "ota",
    prefecture: "tokyo",
    label: "大田区",
    reservationExcluded: false,
  },
  MUNICIPALITY_SUGINAMI: {
    key: "MUNICIPALITY_SUGINAMI",
    slug: "suginami",
    prefecture: "tokyo",
    label: "杉並区",
    reservationExcluded: false,
  },
  MUNICIPALITY_CHUO: {
    key: "MUNICIPALITY_CHUO",
    slug: "chuo",
    prefecture: "tokyo",
    label: "中央区",
    reservationExcluded: false,
  },
  MUNICIPALITY_NAKANO: {
    key: "MUNICIPALITY_NAKANO",
    slug: "nakano",
    prefecture: "tokyo",
    label: "中野区",
    reservationExcluded: true,
  },
  MUNICIPALITY_KAWASAKI: {
    key: "MUNICIPALITY_KAWASAKI",
    slug: "kawasaki",
    prefecture: "kanagawa",
    label: "川崎市",
    reservationExcluded: false,
  },
  MUNICIPALITY_MEGURO: {
    key: "MUNICIPALITY_MEGURO",
    slug: "meguro",
    prefecture: "tokyo",
    label: "目黒区",
    reservationExcluded: false,
  },
  MUNICIPALITY_SETAGAYA: {
    key: "MUNICIPALITY_SETAGAYA",
    slug: "setagaya",
    prefecture: "tokyo",
    label: "世田谷区",
    reservationExcluded: false,
  },
  MUNICIPALITY_ITABASHI: {
    key: "MUNICIPALITY_ITABASHI",
    slug: "itabashi",
    prefecture: "tokyo",
    label: "板橋区",
    reservationExcluded: false,
  },
  MUNICIPALITY_TAITO: {
    key: "MUNICIPALITY_TAITO",
    slug: "taito",
    prefecture: "tokyo",
    label: "台東区",
    reservationExcluded: false,
  },
  MUNICIPALITY_SHINAGAWA: {
    key: "MUNICIPALITY_SHINAGAWA",
    slug: "shinagawa",
    prefecture: "tokyo",
    label: "品川区",
    reservationExcluded: false,
  },
  MUNICIPALITY_SHINJUKU: {
    key: "MUNICIPALITY_SHINJUKU",
    slug: "shinjuku",
    prefecture: "tokyo",
    label: "新宿区",
    reservationExcluded: false,
  },
  MUNICIPALITY_MINATO: {
    key: "MUNICIPALITY_MINATO",
    slug: "minato",
    prefecture: "tokyo",
    label: "港区",
    reservationExcluded: false,
  },
  MUNICIPALITY_ADACHI: {
    key: "MUNICIPALITY_ADACHI",
    slug: "adachi",
    prefecture: "tokyo",
    label: "足立区",
    reservationExcluded: false,
  },
  MUNICIPALITY_KATSUSHIKA: {
    key: "MUNICIPALITY_KATSUSHIKA",
    slug: "katsushika",
    prefecture: "tokyo",
    label: "葛飾区",
    reservationExcluded: false,
  },
} as const satisfies Record<string, MunicipalityConfig>;

export type MunicipalityKey = keyof typeof MUNICIPALITIES;

export const MUNICIPALITY_KEYS = Object.keys(MUNICIPALITIES) as MunicipalityKey[];

export interface ReservationLabels {
  readonly reservationStatus: Readonly<Record<string, string>>;
  readonly reservationDivision: Readonly<Record<string, string>>;
  readonly feeDivision: Readonly<Record<string, string>>;
  // DIVISION_n の時刻は予約システムごとに違い、名前からは午前・午後・夜間が決まらない。
  readonly divisionBands?: Readonly<Record<VacancyBand, readonly ReservationDivision[]>>;
}

const KOUTOU_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "空き",
    [ReservationStatus.STATUS_1]: "予約あり",
    [ReservationStatus.STATUS_2]: "休館日",
    [ReservationStatus.STATUS_3]: "保守日",
    [ReservationStatus.STATUS_4]: "期間外",
    [ReservationStatus.STATUS_5]: "音出し予約",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "午前",
    [ReservationDivision.AFTERNOON]: "午後",
    [ReservationDivision.EVENING]: "夜間",
    [ReservationDivision.MORNING_ONE]: "①",
    [ReservationDivision.MORNING_TWO]: "②",
    [ReservationDivision.AFTERNOON_ONE]: "③",
    [ReservationDivision.AFTERNOON_TWO]: "④",
    [ReservationDivision.EVENING_ONE]: "⑤",
    [ReservationDivision.EVENING_TWO]: "⑥",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.EVENING]: "夜間",
    [FeeDivision.DIVISION_1]: "①",
    [FeeDivision.DIVISION_2]: "②",
    [FeeDivision.DIVISION_3]: "③",
    [FeeDivision.DIVISION_4]: "④",
    [FeeDivision.DIVISION_5]: "⑤",
    [FeeDivision.DIVISION_6]: "⑥",
  },
} as const satisfies ReservationLabels;

const BUNKYO_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "空き",
    [ReservationStatus.STATUS_1]: "一部空き",
    [ReservationStatus.STATUS_2]: "空きなし",
    [ReservationStatus.STATUS_3]: "公開対象外",
    [ReservationStatus.STATUS_4]: "申込期間外",
    [ReservationStatus.STATUS_5]: "施設保守",
    [ReservationStatus.STATUS_6]: "休館",
    [ReservationStatus.STATUS_7]: "工事",
    [ReservationStatus.STATUS_8]: "抽選",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "午前",
    [ReservationDivision.AFTERNOON]: "午後",
    [ReservationDivision.EVENING]: "夜間",
    [ReservationDivision.DIVISION_1]: "1コマ",
    [ReservationDivision.DIVISION_2]: "2コマ",
    [ReservationDivision.DIVISION_3]: "3コマ",
    [ReservationDivision.DIVISION_4]: "4コマ",
    [ReservationDivision.DIVISION_5]: "5コマ",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.EVENING]: "夜間",
    [FeeDivision.DIVISION_1]: "１コマ",
    [FeeDivision.DIVISION_2]: "２コマ",
    [FeeDivision.DIVISION_3]: "３コマ",
    [FeeDivision.DIVISION_4]: "４コマ",
    [FeeDivision.DIVISION_5]: "５コマ",
  },
  divisionBands: {
    morning: [ReservationDivision.DIVISION_1, ReservationDivision.DIVISION_2],
    afternoon: [ReservationDivision.DIVISION_3, ReservationDivision.DIVISION_4],
    evening: [ReservationDivision.DIVISION_5],
  },
} as const satisfies ReservationLabels;

const KITA_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "○",
    [ReservationStatus.STATUS_1]: "△",
    [ReservationStatus.STATUS_2]: "×",
    [ReservationStatus.STATUS_3]: "-",
    [ReservationStatus.STATUS_4]: "休館",
    [ReservationStatus.STATUS_5]: "なし",
    [ReservationStatus.STATUS_6]: "公開対象外",
    [ReservationStatus.STATUS_7]: "抽選",
    [ReservationStatus.STATUS_8]: "整備",
    [ReservationStatus.STATUS_9]: "抽選確認中",
    [ReservationStatus.STATUS_10]: "保守",
    [ReservationStatus.STATUS_11]: "開放",
    [ReservationStatus.STATUS_12]: "使用禁止",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "9:00-12:00",
    [ReservationDivision.AFTERNOON]: "13:00-17:00",
    [ReservationDivision.EVENING]: "18:00-22:00",
    [ReservationDivision.DIVISION_1]: "9:30-11:30",
    [ReservationDivision.DIVISION_2]: "12:00-14:00",
    [ReservationDivision.DIVISION_3]: "14:30-16:30",
    [ReservationDivision.DIVISION_4]: "17:00-19:00",
    [ReservationDivision.DIVISION_5]: "19:30-21:30",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.AFTERNOON_ONE]: "午後1",
    [FeeDivision.AFTERNOON_TWO]: "午後2",
    [FeeDivision.EVENING]: "夜間",
    [FeeDivision.ONE_HOUR]: "1時間",
    [FeeDivision.DIVISION_1]: "①",
    [FeeDivision.DIVISION_2]: "②",
    [FeeDivision.DIVISION_3]: "③",
    [FeeDivision.DIVISION_4]: "④",
    [FeeDivision.DIVISION_5]: "⑤",
  },
  divisionBands: {
    morning: [ReservationDivision.DIVISION_1],
    afternoon: [ReservationDivision.DIVISION_2, ReservationDivision.DIVISION_3],
    evening: [ReservationDivision.DIVISION_4, ReservationDivision.DIVISION_5],
  },
} as const satisfies ReservationLabels;

const KITA_COCOKITA_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "○",
    [ReservationStatus.STATUS_2]: "×",
    [ReservationStatus.STATUS_3]: "-",
    [ReservationStatus.STATUS_4]: "休館",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "9:00-11:45",
    [ReservationDivision.AFTERNOON_ONE]: "12:00-14:45",
    [ReservationDivision.AFTERNOON_TWO]: "15:00-17:45",
    [ReservationDivision.EVENING]: "18:00-20:45",
    [ReservationDivision.DIVISION_6]: "9:00-10:45",
    [ReservationDivision.DIVISION_7]: "11:00-12:45",
    [ReservationDivision.DIVISION_8]: "13:00-14:45",
    [ReservationDivision.DIVISION_9]: "15:00-16:45",
    [ReservationDivision.DIVISION_10]: "17:00-18:45",
    [ReservationDivision.DIVISION_11]: "9:00-10:00",
    [ReservationDivision.DIVISION_12]: "10:15-11:15",
    [ReservationDivision.DIVISION_13]: "11:30-12:30",
    [ReservationDivision.DIVISION_14]: "12:45-13:45",
    [ReservationDivision.DIVISION_15]: "14:00-15:00",
    [ReservationDivision.DIVISION_16]: "15:15-16:15",
    [ReservationDivision.DIVISION_17]: "16:30-17:30",
    [ReservationDivision.DIVISION_18]: "17:45-18:45",
    [ReservationDivision.DIVISION_19]: "19:00-20:45",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON_ONE]: "午後1",
    [FeeDivision.AFTERNOON_TWO]: "午後2",
    [FeeDivision.EVENING]: "夜間",
    [FeeDivision.ONE_HOUR]: "1時間",
    [FeeDivision.DIVISION_6]: "9:00-10:45",
    [FeeDivision.DIVISION_7]: "11:00-12:45",
    [FeeDivision.DIVISION_8]: "13:00-14:45",
    [FeeDivision.DIVISION_9]: "15:00-16:45",
    [FeeDivision.DIVISION_10]: "17:00-18:45",
  },
  divisionBands: {
    morning: [
      ReservationDivision.DIVISION_6,
      ReservationDivision.DIVISION_7,
      ReservationDivision.DIVISION_11,
      ReservationDivision.DIVISION_12,
      ReservationDivision.DIVISION_13,
    ],
    afternoon: [
      ReservationDivision.DIVISION_8,
      ReservationDivision.DIVISION_9,
      ReservationDivision.DIVISION_14,
      ReservationDivision.DIVISION_15,
      ReservationDivision.DIVISION_16,
      ReservationDivision.DIVISION_17,
    ],
    evening: [
      ReservationDivision.DIVISION_10,
      ReservationDivision.DIVISION_18,
      ReservationDivision.DIVISION_19,
    ],
  },
} as const satisfies ReservationLabels;

const TOSHIMA_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "空き",
    [ReservationStatus.STATUS_1]: "一部空き",
    [ReservationStatus.STATUS_2]: "空きなし",
    [ReservationStatus.STATUS_3]: "申込期間外",
    [ReservationStatus.STATUS_4]: "休館",
    [ReservationStatus.STATUS_5]: "休館日",
    [ReservationStatus.STATUS_6]: "なし",
    [ReservationStatus.STATUS_7]: "公開対象外",
    [ReservationStatus.STATUS_8]: "抽選",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "午前",
    [ReservationDivision.AFTERNOON]: "午後",
    [ReservationDivision.EVENING]: "夜間",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.EVENING]: "夜間",
    [FeeDivision.ONE_HOUR]: "1時間",
  },
} as const satisfies ReservationLabels;

const EDOGAWA_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "空き",
    [ReservationStatus.STATUS_1]: "一部空き",
    [ReservationStatus.STATUS_2]: "空きなし",
    [ReservationStatus.STATUS_3]: "申込期間外",
    [ReservationStatus.STATUS_4]: "公開対象外",
    [ReservationStatus.STATUS_5]: "抽選",
    [ReservationStatus.STATUS_6]: "休館",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "午前",
    [ReservationDivision.AFTERNOON]: "午後",
    [ReservationDivision.EVENING]: "夜間",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.AFTERNOON_ONE]: "午後1",
    [FeeDivision.AFTERNOON_TWO]: "午後2",
    [FeeDivision.EVENING]: "夜間",
    [FeeDivision.EVENING_ONE]: "夜間1",
    [FeeDivision.EVENING_TWO]: "夜間2",
    [FeeDivision.ONE_HOUR]: "1時間",
  },
} as const satisfies ReservationLabels;

const ARAKAWA_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "○",
    [ReservationStatus.STATUS_1]: "×",
    [ReservationStatus.STATUS_2]: "保守",
    [ReservationStatus.STATUS_3]: "休館",
    [ReservationStatus.STATUS_4]: "開放",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "午前",
    [ReservationDivision.AFTERNOON]: "午後",
    [ReservationDivision.AFTERNOON_ONE]: "午後1",
    [ReservationDivision.AFTERNOON_TWO]: "午後2",
    [ReservationDivision.EVENING]: "夜間",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.AFTERNOON_ONE]: "午後1",
    [FeeDivision.AFTERNOON_TWO]: "午後2",
    [FeeDivision.EVENING]: "夜間",
  },
} as const satisfies ReservationLabels;

const SUMIDA_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "空き",
    [ReservationStatus.STATUS_1]: "一部空き",
    [ReservationStatus.STATUS_2]: "空きなし",
    [ReservationStatus.STATUS_3]: "申込期間外",
    [ReservationStatus.STATUS_4]: "休館",
    [ReservationStatus.STATUS_5]: "なし",
    [ReservationStatus.STATUS_6]: "公開対象外",
    [ReservationStatus.STATUS_7]: "抽選",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "午前",
    [ReservationDivision.AFTERNOON]: "午後",
    [ReservationDivision.EVENING]: "夜間",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.EVENING]: "夜間",
    [FeeDivision.ONE_HOUR]: "1時間",
  },
} as const satisfies ReservationLabels;

const OTA_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "空き",
    [ReservationStatus.STATUS_1]: "予約済",
    [ReservationStatus.STATUS_2]: "空枠なし",
    [ReservationStatus.STATUS_3]: "休館日",
    [ReservationStatus.STATUS_4]: "保守点検",
    [ReservationStatus.STATUS_5]: "利用中止",
    // STATUS_6 は欠番。詰めると保存データと scraper の STATUS_MAP の書き換えを伴う
    [ReservationStatus.STATUS_7]: "利用不可",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "午前",
    [ReservationDivision.AFTERNOON]: "午後",
    [ReservationDivision.AFTERNOON_ONE]: "午後1",
    [ReservationDivision.AFTERNOON_TWO]: "午後2",
    [ReservationDivision.EVENING]: "夜間",
    [ReservationDivision.EVENING_ONE]: "夜間1",
    [ReservationDivision.EVENING_TWO]: "夜間2",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.EVENING]: "夜間",
    [FeeDivision.TWO_HOUR]: "1コマ",
  },
} as const satisfies ReservationLabels;

const SUGINAMI_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "予約可",
    [ReservationStatus.STATUS_1]: "予約不可",
    [ReservationStatus.STATUS_2]: "期間外",
    [ReservationStatus.STATUS_3]: "未確定/ホール未確定",
    [ReservationStatus.STATUS_4]: "休館",
    [ReservationStatus.STATUS_5]: "施設保守",
    [ReservationStatus.STATUS_6]: "その他",
    [ReservationStatus.STATUS_7]: "悪天候",
    [ReservationStatus.STATUS_8]: "工事",
    [ReservationStatus.STATUS_9]: "閉鎖",
    [ReservationStatus.STATUS_10]: "選挙",
    [ReservationStatus.STATUS_11]: "イベント",
    [ReservationStatus.STATUS_12]: "開放待ち",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "午前",
    [ReservationDivision.AFTERNOON]: "午後",
    [ReservationDivision.AFTERNOON_ONE]: "午後1",
    [ReservationDivision.AFTERNOON_TWO]: "午後2",
    [ReservationDivision.EVENING]: "夜間",
    [ReservationDivision.DIVISION_1]: "9時-",
    [ReservationDivision.DIVISION_2]: "10時-",
    [ReservationDivision.DIVISION_3]: "11時-",
    [ReservationDivision.DIVISION_4]: "12時-",
    [ReservationDivision.DIVISION_5]: "13時-",
    [ReservationDivision.DIVISION_6]: "14時-",
    [ReservationDivision.DIVISION_7]: "15時-",
    [ReservationDivision.DIVISION_8]: "16時-",
    [ReservationDivision.DIVISION_9]: "17時-",
    [ReservationDivision.DIVISION_10]: "18時-",
    [ReservationDivision.DIVISION_11]: "19時-",
    [ReservationDivision.DIVISION_12]: "20時-",
  },
  // ReservationDivision キーを流用しない。data/institutions/tokyo-suginami.json は FEE_DIVISION_* キーを使う
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.AFTERNOON_ONE]: "午後1",
    [FeeDivision.AFTERNOON_TWO]: "午後2",
    [FeeDivision.EVENING]: "夜間",
    [FeeDivision.ONE_HOUR]: "1時間",
  },
  divisionBands: {
    morning: [
      ReservationDivision.DIVISION_1,
      ReservationDivision.DIVISION_2,
      ReservationDivision.DIVISION_3,
    ],
    afternoon: [
      ReservationDivision.DIVISION_4,
      ReservationDivision.DIVISION_5,
      ReservationDivision.DIVISION_6,
      ReservationDivision.DIVISION_7,
      ReservationDivision.DIVISION_8,
    ],
    evening: [
      ReservationDivision.DIVISION_9,
      ReservationDivision.DIVISION_10,
      ReservationDivision.DIVISION_11,
      ReservationDivision.DIVISION_12,
    ],
  },
} as const satisfies ReservationLabels;

const SUGINAMI_KOUKAIDOU_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "空き",
    [ReservationStatus.STATUS_1]: "予約済",
    [ReservationStatus.STATUS_2]: "受付期間外",
    [ReservationStatus.STATUS_3]: "抽選締切",
    [ReservationStatus.STATUS_4]: "休館",
    [ReservationStatus.STATUS_5]: "保守",
    [ReservationStatus.STATUS_6]: "下見会",
    [ReservationStatus.STATUS_7]: "プロセニアム設置",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "9:00-12:00",
    [ReservationDivision.AFTERNOON]: "13:00-17:00",
    [ReservationDivision.EVENING]: "18:00-22:00",
    [ReservationDivision.DIVISION_1]: "9:00-10:00",
    [ReservationDivision.DIVISION_2]: "10:00-11:00",
    [ReservationDivision.DIVISION_3]: "11:00-12:00",
    [ReservationDivision.DIVISION_4]: "12:00-13:00",
    [ReservationDivision.DIVISION_5]: "13:00-14:00",
    [ReservationDivision.DIVISION_6]: "14:00-15:00",
    [ReservationDivision.DIVISION_7]: "15:00-16:00",
    [ReservationDivision.DIVISION_8]: "16:00-17:00",
    [ReservationDivision.DIVISION_9]: "17:00-18:00",
    [ReservationDivision.DIVISION_10]: "18:00-19:00",
    [ReservationDivision.DIVISION_11]: "19:00-20:00",
    [ReservationDivision.DIVISION_12]: "20:00-21:00",
    [ReservationDivision.DIVISION_13]: "21:00-22:00",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.EVENING]: "夜間",
    [FeeDivision.ONE_HOUR]: "1時間",
  },
  divisionBands: {
    morning: [
      ReservationDivision.DIVISION_1,
      ReservationDivision.DIVISION_2,
      ReservationDivision.DIVISION_3,
    ],
    afternoon: [
      ReservationDivision.DIVISION_4,
      ReservationDivision.DIVISION_5,
      ReservationDivision.DIVISION_6,
      ReservationDivision.DIVISION_7,
      ReservationDivision.DIVISION_8,
    ],
    evening: [
      ReservationDivision.DIVISION_9,
      ReservationDivision.DIVISION_10,
      ReservationDivision.DIVISION_11,
      ReservationDivision.DIVISION_12,
      ReservationDivision.DIVISION_13,
    ],
  },
} as const satisfies ReservationLabels;

const CHUO_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "空き",
    [ReservationStatus.STATUS_1]: "一部空き",
    [ReservationStatus.STATUS_2]: "空きなし",
    [ReservationStatus.STATUS_3]: "申込期間外",
    [ReservationStatus.STATUS_4]: "休館",
    [ReservationStatus.STATUS_5]: "なし",
    [ReservationStatus.STATUS_6]: "公開対象外",
    [ReservationStatus.STATUS_7]: "抽選",
    [ReservationStatus.STATUS_8]: "整備",
    [ReservationStatus.STATUS_9]: "抽選確認中",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "午前",
    [ReservationDivision.AFTERNOON]: "午後",
    [ReservationDivision.EVENING]: "夜間",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.EVENING]: "夜間",
  },
} as const satisfies ReservationLabels;

const NAKANO_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "空き",
    [ReservationStatus.STATUS_1]: "一部空き",
    [ReservationStatus.STATUS_2]: "空きなし",
    [ReservationStatus.STATUS_3]: "申込期間外",
    [ReservationStatus.STATUS_4]: "休館",
    [ReservationStatus.STATUS_5]: "公開対象外",
    [ReservationStatus.STATUS_6]: "抽選",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "午前",
    [ReservationDivision.AFTERNOON]: "午後",
    [ReservationDivision.EVENING]: "夜間",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.AFTERNOON_ONE]: "午後1",
    [FeeDivision.AFTERNOON_TWO]: "午後2",
    [FeeDivision.EVENING]: "夜間",
    [FeeDivision.ONE_HOUR]: "1時間",
    [FeeDivision.TWO_HOUR]: "2時間",
  },
} as const satisfies ReservationLabels;

const KAWASAKI_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "空き",
    [ReservationStatus.STATUS_1]: "予約あり",
    [ReservationStatus.STATUS_2]: "休館日",
    [ReservationStatus.STATUS_3]: "保守日・主催事業",
    [ReservationStatus.STATUS_4]: "一般開放",
    [ReservationStatus.STATUS_5]: "雨天",
    [ReservationStatus.STATUS_6]: "受付期間外",
    [ReservationStatus.STATUS_7]: "時間外",
    [ReservationStatus.STATUS_8]: "取消処理中",
    [ReservationStatus.STATUS_9]: "開放予定",
    [ReservationStatus.STATUS_10]: "利用不可",
    [ReservationStatus.STATUS_11]: "仮予約",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "午前",
    [ReservationDivision.AFTERNOON]: "午後",
    [ReservationDivision.AFTERNOON_ONE]: "午後１",
    [ReservationDivision.AFTERNOON_TWO]: "午後２",
    [ReservationDivision.EVENING]: "夜間",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.AFTERNOON_ONE]: "午後1",
    [FeeDivision.AFTERNOON_TWO]: "午後2",
    [FeeDivision.EVENING]: "夜間",
  },
} as const satisfies ReservationLabels;

const MEGURO_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "空き",
    [ReservationStatus.STATUS_1]: "一部空き",
    [ReservationStatus.STATUS_2]: "空きなし",
    [ReservationStatus.STATUS_3]: "申込期間外",
    [ReservationStatus.STATUS_4]: "公開対象外",
    [ReservationStatus.STATUS_5]: "休館",
    [ReservationStatus.STATUS_6]: "抽選",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "午前",
    [ReservationDivision.AFTERNOON]: "午後",
    [ReservationDivision.AFTERNOON_ONE]: "午後1",
    [ReservationDivision.AFTERNOON_TWO]: "午後2",
    [ReservationDivision.EVENING]: "夜間",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.AFTERNOON_ONE]: "午後1",
    [FeeDivision.AFTERNOON_TWO]: "午後2",
    [FeeDivision.EVENING]: "夜間",
  },
} as const satisfies ReservationLabels;

const SETAGAYA_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "空き",
    [ReservationStatus.STATUS_1]: "一部空き",
    [ReservationStatus.STATUS_2]: "空きなし",
    [ReservationStatus.STATUS_3]: "申込期間外",
    [ReservationStatus.STATUS_4]: "公開対象外",
    [ReservationStatus.STATUS_5]: "休館",
    [ReservationStatus.STATUS_6]: "なし",
    [ReservationStatus.STATUS_7]: "個人開放",
    [ReservationStatus.STATUS_8]: "施設保守",
    [ReservationStatus.STATUS_9]: "取消処理中",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "午前",
    [ReservationDivision.MORNING_ONE]: "午前1",
    [ReservationDivision.MORNING_TWO]: "午前2",
    [ReservationDivision.AFTERNOON_ONE]: "午後A",
    [ReservationDivision.AFTERNOON_TWO]: "午後B",
    [ReservationDivision.EVENING_ONE]: "夕方",
    [ReservationDivision.EVENING_TWO]: "夜間",
    [ReservationDivision.EVENING]: "夜間",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.MORNING_ONE]: "午前1",
    [FeeDivision.MORNING_TWO]: "午前2",
    [FeeDivision.AFTERNOON_ONE]: "午後A",
    [FeeDivision.AFTERNOON_TWO]: "午後B",
    [FeeDivision.EVENING_ONE]: "夕方",
    [FeeDivision.EVENING_TWO]: "夜間",
    [FeeDivision.EVENING]: "夜間",
  },
} as const satisfies ReservationLabels;

const TAITO_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "空き",
    [ReservationStatus.STATUS_1]: "一部空き",
    [ReservationStatus.STATUS_2]: "空きなし",
    [ReservationStatus.STATUS_3]: "受付期間外",
    [ReservationStatus.STATUS_4]: "休館日",
    [ReservationStatus.STATUS_5]: "保守作業",
    [ReservationStatus.STATUS_6]: "休館",
    [ReservationStatus.STATUS_7]: "工事",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "午前",
    [ReservationDivision.AFTERNOON]: "午後",
    [ReservationDivision.EVENING_ONE]: "夜間1",
    [ReservationDivision.EVENING_TWO]: "夜間2",
    [ReservationDivision.DIVISION_1]: "全日",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.EVENING_ONE]: "夜間1",
    [FeeDivision.EVENING_TWO]: "夜間1・2",
    [FeeDivision.DIVISION_1]: "全日",
  },
  divisionBands: {
    morning: [ReservationDivision.DIVISION_1],
    afternoon: [ReservationDivision.DIVISION_1],
    evening: [ReservationDivision.DIVISION_1],
  },
} as const satisfies ReservationLabels;

const SHINAGAWA_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "空き",
    [ReservationStatus.STATUS_1]: "予約あり",
    [ReservationStatus.STATUS_2]: "休館日",
    [ReservationStatus.STATUS_3]: "保守日",
    [ReservationStatus.STATUS_4]: "受付期間外",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "午前",
    [ReservationDivision.AFTERNOON]: "午後",
    [ReservationDivision.EVENING]: "夜間",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.EVENING]: "夜間",
  },
} as const satisfies ReservationLabels;

const SHINJUKU_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "空き",
    [ReservationStatus.STATUS_1]: "予約あり",
    [ReservationStatus.STATUS_2]: "休館日",
    [ReservationStatus.STATUS_3]: "保守日",
    [ReservationStatus.STATUS_4]: "受付期間外",
    [ReservationStatus.STATUS_5]: "雨天",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "午前",
    [ReservationDivision.AFTERNOON]: "午後",
    [ReservationDivision.AFTERNOON_ONE]: "午後1",
    [ReservationDivision.AFTERNOON_TWO]: "午後2",
    [ReservationDivision.EVENING_ONE]: "夜間1",
    [ReservationDivision.EVENING_TWO]: "夜間2",
    [ReservationDivision.EVENING]: "夜間",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.AFTERNOON_ONE]: "午後1",
    [FeeDivision.AFTERNOON_TWO]: "午後2",
    [FeeDivision.EVENING_ONE]: "夜間1",
    [FeeDivision.EVENING_TWO]: "夜間2",
    [FeeDivision.EVENING]: "夜間",
  },
} as const satisfies ReservationLabels;

const MINATO_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "空き",
    [ReservationStatus.STATUS_1]: "予約あり",
    [ReservationStatus.STATUS_2]: "休館日",
    [ReservationStatus.STATUS_3]: "保守日",
    [ReservationStatus.STATUS_4]: "受付期間外",
    [ReservationStatus.STATUS_5]: "閉館",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "午前",
    [ReservationDivision.AFTERNOON]: "午後",
    [ReservationDivision.EVENING]: "夜間",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.EVENING]: "夜間",
  },
} as const satisfies ReservationLabels;

const ADACHI_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "空き",
    [ReservationStatus.STATUS_1]: "予約あり",
    [ReservationStatus.STATUS_2]: "休館",
    [ReservationStatus.STATUS_3]: "保守",
    [ReservationStatus.STATUS_4]: "受付期間外",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "午前",
    [ReservationDivision.AFTERNOON]: "午後",
    [ReservationDivision.AFTERNOON_ONE]: "午後1",
    [ReservationDivision.AFTERNOON_TWO]: "午後2",
    [ReservationDivision.EVENING]: "夜間",
    [ReservationDivision.EVENING_ONE]: "夜間1",
    [ReservationDivision.EVENING_TWO]: "夜間2",
    [ReservationDivision.DIVISION_1]: "9:00-10:00",
    [ReservationDivision.DIVISION_2]: "10:00-11:00",
    [ReservationDivision.DIVISION_3]: "11:00-12:00",
    [ReservationDivision.DIVISION_4]: "12:00-13:00",
    [ReservationDivision.DIVISION_5]: "13:00-14:00",
    [ReservationDivision.DIVISION_6]: "14:00-15:00",
    [ReservationDivision.DIVISION_7]: "15:00-16:00",
    [ReservationDivision.DIVISION_8]: "16:00-17:00",
    [ReservationDivision.DIVISION_9]: "17:00-18:00",
    [ReservationDivision.DIVISION_10]: "18:00-19:00",
    [ReservationDivision.DIVISION_11]: "19:00-20:00",
    [ReservationDivision.DIVISION_12]: "20:00-21:00",
    [ReservationDivision.DIVISION_13]: "21:00-21:30",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.AFTERNOON_ONE]: "午後1",
    [FeeDivision.AFTERNOON_TWO]: "午後2",
    [FeeDivision.EVENING]: "夜間",
    [FeeDivision.EVENING_ONE]: "夜間1",
    [FeeDivision.EVENING_TWO]: "夜間2",
    [FeeDivision.ONE_HOUR]: "1時間",
  },
  divisionBands: {
    morning: [
      ReservationDivision.DIVISION_1,
      ReservationDivision.DIVISION_2,
      ReservationDivision.DIVISION_3,
    ],
    afternoon: [
      ReservationDivision.DIVISION_4,
      ReservationDivision.DIVISION_5,
      ReservationDivision.DIVISION_6,
      ReservationDivision.DIVISION_7,
      ReservationDivision.DIVISION_8,
    ],
    evening: [
      ReservationDivision.DIVISION_9,
      ReservationDivision.DIVISION_10,
      ReservationDivision.DIVISION_11,
      ReservationDivision.DIVISION_12,
      ReservationDivision.DIVISION_13,
    ],
  },
} as const satisfies ReservationLabels;

const KATSUSHIKA_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "空き",
    [ReservationStatus.STATUS_1]: "予約あり",
    [ReservationStatus.STATUS_2]: "選択不可",
    [ReservationStatus.STATUS_3]: "休館",
    [ReservationStatus.STATUS_4]: "保守点検",
    [ReservationStatus.STATUS_5]: "悪天候",
    [ReservationStatus.STATUS_6]: "受付期間外",
    [ReservationStatus.STATUS_7]: "予約不可",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "午前",
    [ReservationDivision.AFTERNOON]: "午後",
    [ReservationDivision.AFTERNOON_ONE]: "午後1",
    [ReservationDivision.AFTERNOON_TWO]: "午後2",
    [ReservationDivision.EVENING]: "夜間",
    [ReservationDivision.DIVISION_1]: "8:00-9:00",
    [ReservationDivision.DIVISION_2]: "9:00-10:00",
    [ReservationDivision.DIVISION_3]: "10:00-11:00",
    [ReservationDivision.DIVISION_4]: "11:00-12:00",
    [ReservationDivision.DIVISION_5]: "12:00-13:00",
    [ReservationDivision.DIVISION_6]: "13:00-14:00",
    [ReservationDivision.DIVISION_7]: "14:00-15:00",
    [ReservationDivision.DIVISION_8]: "15:00-16:00",
    [ReservationDivision.DIVISION_9]: "16:00-17:00",
    [ReservationDivision.DIVISION_10]: "17:00-18:00",
    [ReservationDivision.DIVISION_11]: "18:00-19:00",
    [ReservationDivision.DIVISION_12]: "19:00-20:00",
    [ReservationDivision.DIVISION_13]: "20:00-21:00",
    [ReservationDivision.DIVISION_14]: "21:00-22:00",
    [ReservationDivision.DIVISION_15]: "22:00-23:00",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.AFTERNOON_ONE]: "午後1",
    [FeeDivision.AFTERNOON_TWO]: "午後2",
    [FeeDivision.EVENING]: "夜間",
    [FeeDivision.ONE_HOUR]: "1時間",
  },
  divisionBands: {
    morning: [
      ReservationDivision.DIVISION_1,
      ReservationDivision.DIVISION_2,
      ReservationDivision.DIVISION_3,
      ReservationDivision.DIVISION_4,
    ],
    afternoon: [
      ReservationDivision.DIVISION_5,
      ReservationDivision.DIVISION_6,
      ReservationDivision.DIVISION_7,
      ReservationDivision.DIVISION_8,
      ReservationDivision.DIVISION_9,
    ],
    evening: [
      ReservationDivision.DIVISION_10,
      ReservationDivision.DIVISION_11,
      ReservationDivision.DIVISION_12,
      ReservationDivision.DIVISION_13,
      ReservationDivision.DIVISION_14,
      ReservationDivision.DIVISION_15,
    ],
  },
} as const satisfies ReservationLabels;

const ITABASHI_LABELS = {
  reservationStatus: {
    [ReservationStatus.VACANT]: "空き",
    [ReservationStatus.STATUS_1]: "予約あり",
    [ReservationStatus.STATUS_2]: "休館日",
    [ReservationStatus.STATUS_3]: "利用不可",
  },
  reservationDivision: {
    [ReservationDivision.MORNING]: "9:00-12:00",
    [ReservationDivision.AFTERNOON]: "13:00-17:00",
    [ReservationDivision.AFTERNOON_ONE]: "12:00-14:00",
    [ReservationDivision.AFTERNOON_TWO]: "14:30-16:30",
    [ReservationDivision.EVENING]: "18:00-21:30",
    [ReservationDivision.EVENING_ONE]: "17:00-19:00",
    [ReservationDivision.EVENING_TWO]: "19:30-21:30",
  },
  feeDivision: {
    [FeeDivision.MORNING]: "午前",
    [FeeDivision.AFTERNOON]: "午後",
    [FeeDivision.AFTERNOON_ONE]: "12:00-14:00",
    [FeeDivision.AFTERNOON_TWO]: "14:30-16:30",
    [FeeDivision.EVENING]: "夜間",
    [FeeDivision.EVENING_ONE]: "17:00-19:00",
    [FeeDivision.EVENING_TWO]: "19:30-21:30",
  },
} as const satisfies ReservationLabels;

export interface SourcedRule {
  readonly sourceUrl: string;
  readonly checkedAt: string; // YYYY-MM-DD
}

export type RoomKind = "hall";

export interface RoomKindRules<T> {
  readonly default: T;
  // null はその種別を調べていない印。既定値に落とすと別の日程を正しいかのように見せてしまう。
  readonly byRoomKind?: Partial<Record<RoomKind, T | null>>;
  // 同じ種別でも建物や部屋で規則が違うので、部屋の id で種別より優先して上書きする。
  readonly byInstitution?: Readonly<Record<string, T | null>>;
}

export interface CycleDate {
  readonly monthsBefore: number;
  readonly day: number | "last";
  readonly time?: string; // HH:MM
  // month は計算した日付の暦の月。年末年始だけ日がずれる規則に使う。
  readonly exceptions?: readonly { readonly month: number; readonly day: number | "last" }[];
}

export interface ReservationCycle extends SourcedRule {
  readonly lottery?: {
    readonly start: CycleDate;
    readonly end: CycleDate;
    readonly result: CycleDate;
  };
  readonly firstComeStart: CycleDate;
  readonly note?: string;
}

export type OutsiderAccess = "allowed" | "limited" | "denied";

export interface AccessRule {
  readonly outsiders: OutsiderAccess;
  readonly detail: string;
}

export interface Eligibility extends SourcedRule {
  readonly lottery: AccessRule;
  readonly firstCome: AccessRule;
  readonly registration?: string;
  readonly note?: string;
  readonly relatedUrls?: readonly string[];
}

export type Weekday = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat";

/** JST の時の半開区間 [start, end)。weekday は窓が始まる日の曜日で、無ければ毎日 */
export type MaintenanceWindowJst = readonly [start: number, end: number, weekday?: Weekday];

export interface ReservationSystemConfig extends ReservationLabels {
  /** scraper の target 名。scraped なら同名のディレクトリがある */
  readonly key: string;
  readonly municipality: MunicipalityKey;
  readonly label: string;
  readonly url: string;
  readonly scraped: boolean;
  readonly scraperCiExcluded?: boolean;
  /** サイトが GitHub Actions からの接続を遮断している */
  readonly scraperViaJpProxy?: boolean;
  readonly maintenanceWindowJst?: MaintenanceWindowJst;
  readonly reservationCycle?: RoomKindRules<ReservationCycle>;
  readonly eligibility?: RoomKindRules<Eligibility>;
}

export function getRoomKind(institution: { hall?: unknown }): RoomKind | undefined {
  return institution.hall ? "hall" : undefined;
}

export function resolveRoomKindRule<T>(
  rules: RoomKindRules<T> | undefined,
  roomKind: RoomKind | undefined
): T | undefined {
  if (!rules) return undefined;
  if (roomKind && rules.byRoomKind && roomKind in rules.byRoomKind) {
    return rules.byRoomKind[roomKind] ?? undefined;
  }
  return rules.default;
}

export function resolveInstitutionRule<T>(
  rules: RoomKindRules<T> | undefined,
  institution: { id: string; hall?: unknown }
): T | undefined {
  if (rules?.byInstitution && Object.hasOwn(rules.byInstitution, institution.id)) {
    return rules.byInstitution[institution.id] ?? undefined;
  }
  return resolveRoomKindRule(rules, getRoomKind(institution));
}

const MEGURO_COMMUNITY_ROOM_CYCLE = {
  lottery: {
    start: { monthsBefore: 4, day: 1 },
    end: { monthsBefore: 4, day: "last" },
    result: { monthsBefore: 3, day: 2 },
  },
  firstComeStart: { monthsBefore: 3, day: 5 },
  note: "コミュニティルームの日程。先着は登録団体（区民団体）から始まり、一般団体は2か月前の1日から、すべての団体は1か月前の1日から",
  sourceUrl: "https://www.city.meguro.tokyo.jp/toubu/kusei/onlineservice/communityroom.html",
  checkedAt: "2026-12-18",
} as const satisfies ReservationCycle;

export const RESERVATION_SYSTEMS = {
  "tokyo-koutou": {
    key: "tokyo-koutou",
    municipality: "MUNICIPALITY_KOUTOU",
    ...KOUTOU_LABELS,
    label: "江東区文化コミュニティ財団 施設予約システム",
    url: "https://www.kcf.or.jp/yoyaku/shisetsu/",
    scraped: true,
  },
  "tokyo-bunkyo": {
    key: "tokyo-bunkyo",
    municipality: "MUNICIPALITY_BUNKYO",
    ...BUNKYO_LABELS,
    label: "文京区施設予約システム",
    url: "https://www.shisetsu.city.bunkyo.lg.jp/user/Home",
    scraped: true,
    reservationCycle: {
      default: {
        lottery: {
          start: { monthsBefore: 3, day: 20 },
          end: { monthsBefore: 3, day: "last", exceptions: [{ month: 12, day: 28 }] },
          result: { monthsBefore: 2, day: 1, time: "09:00", exceptions: [{ month: 1, day: 4 }] },
        },
        firstComeStart: { monthsBefore: 2, day: 8, time: "09:00" },
        note: "区民センターの日程",
        sourceUrl: "https://www.city.bunkyo.lg.jp/shisetsu/kumin/shukai/kumincenter.html",
        checkedAt: "2026-12-18",
      },
      byRoomKind: { hall: null },
      byInstitution: {
        "e3832387-8fc0-4b64-886f-5fc361ca344d": null,
        "39558a3c-6df6-4f08-8139-dab9bff422c0": null,
        "a7b76f6d-7489-4bcd-9525-9b6195179cd5": null,
        "87743200-2d23-4ed8-b857-6528aaeb0a9d": null,
        "5e9ddcd9-414b-4804-8579-57244787172e": null,
        "312bafe6-2451-4e66-ba6a-5791db287582": null,
        "efdf9f12-5b36-42d1-94b5-05d2b1d94ea5": null,
        "c64c6cd1-048e-42e5-9437-aa6056681f26": null,
        "ca453826-ea31-40b1-8614-ae5ee0e82745": null,
        "e042b76f-84d2-43ec-962a-bc19cef55393": null,
        "3d9568fe-e3f5-4d60-8455-913a4ec57403": null,
        "f270e13d-be4e-430b-b6d8-451247c4dd39": null,
        "e07754db-d586-4cf4-be43-2381d64988c5": null,
        "020e4cc8-8a12-496e-8963-e93369ddf18a": null,
        "f48c4b7e-afa5-4868-9e4f-c6a924b11e59": null,
      },
    },
    eligibility: {
      default: {
        lottery: {
          outsiders: "denied",
          detail:
            "区民センターの会議室は区内在住・在勤・在学の人と、区内にある会社・団体・学校などだけが使える",
        },
        firstCome: {
          outsiders: "denied",
          detail: "先着の空室申込も同じ条件",
        },
        registration: "窓口で利用者登録をする。氏名・団体名と住所・所在地を証明するものが要る",
        note: "区民センターの条件",
        sourceUrl: "https://www.city.bunkyo.lg.jp/shisetsu/kumin/shukai/kumincenter.html",
        checkedAt: "2026-12-18",
      },
      byRoomKind: { hall: null },
    },
  },
  "tokyo-kita": {
    key: "tokyo-kita",
    municipality: "MUNICIPALITY_KITA",
    ...KITA_LABELS,
    label: "北区施設予約システム",
    url: "https://kita-yoyaku.openreaf02.jp/",
    scraped: true,
  },
  "tokyo-kita-genkiplaza": {
    key: "tokyo-kita-genkiplaza",
    municipality: "MUNICIPALITY_KITA",
    ...KITA_LABELS,
    label: "北区立元気ぷらざ",
    url: "https://genkiplaza.tokyo.jp/yoyaku/user.cgi",
    scraped: true,
  },
  "tokyo-kita-cocokita": {
    key: "tokyo-kita-cocokita",
    municipality: "MUNICIPALITY_KITA",
    ...KITA_COCOKITA_LABELS,
    label: "北区 ココキタ",
    url: "https://k5.p-kashikan.jp/cocokita/",
    scraped: true,
    scraperViaJpProxy: true,
  },
  "tokyo-toshima": {
    key: "tokyo-toshima",
    municipality: "MUNICIPALITY_TOSHIMA",
    ...TOSHIMA_LABELS,
    label: "豊島区施設予約システム",
    url: "https://www2.pf489.com/toshima/WebR/",
    scraped: true,
    scraperViaJpProxy: true,
  },
  "tokyo-edogawa": {
    key: "tokyo-edogawa",
    municipality: "MUNICIPALITY_EDOGAWA",
    ...EDOGAWA_LABELS,
    label: "江戸川区施設予約システム",
    url: "https://www.shisetsuyoyaku.city.edogawa.tokyo.jp/user/Home",
    scraped: true,
    eligibility: {
      default: {
        lottery: {
          outsiders: "limited",
          detail: "区民館・コミュニティ会館の集会室や諸室の抽選は、サークル団体だけ",
        },
        firstCome: {
          outsiders: "allowed",
          detail: "一般（区外）の個人登録でも予約できる",
        },
        registration:
          "サークル団体は5名以上。文化活動団体なら区内在住・在勤・在学者が3分の2以上（青年・熟年者・障害者団体などは別の要件）",
        note: "集会室・諸室の条件",
        sourceUrl:
          "https://www.city.edogawa.tokyo.jp/e030/qa/kusejoho/onlineservice/shisetsu/touroku/004.html",
        checkedAt: "2026-12-18",
        relatedUrls: [
          "https://www.city.edogawa.tokyo.jp/e030/qa/kusejoho/onlineservice/shisetsu/touroku/010.html",
        ],
      },
      byRoomKind: {
        hall: {
          lottery: {
            outsiders: "allowed",
            detail:
              "ホール利用の抽選は一般（区外）の個人登録でも申し込める。総合文化センターとタワーホール船堀は大型文化施設利用団体（区外）の登録が要る",
          },
          firstCome: {
            outsiders: "allowed",
            detail: "一般（区外）の個人登録でも予約できる",
          },
          note: "ホール利用の条件",
          sourceUrl:
            "https://www.city.edogawa.tokyo.jp/e030/qa/kusejoho/onlineservice/shisetsu/touroku/004.html",
          checkedAt: "2026-12-18",
        },
      },
    },
  },
  "tokyo-arakawa": {
    key: "tokyo-arakawa",
    municipality: "MUNICIPALITY_ARAKAWA",
    ...ARAKAWA_LABELS,
    label: "荒川区施設予約システム",
    url: "https://shisetsu.city.arakawa.tokyo.jp/stagia/reserve/gin_menu",
    scraped: true,
  },
  "tokyo-sumida": {
    key: "tokyo-sumida",
    municipality: "MUNICIPALITY_SUMIDA",
    ...SUMIDA_LABELS,
    label: "墨田区施設予約システム",
    url: "https://yoyaku03.city.sumida.lg.jp/user/Home",
    scraped: true,
    scraperViaJpProxy: true,
  },
  "tokyo-ota": {
    key: "tokyo-ota",
    municipality: "MUNICIPALITY_OTA",
    ...OTA_LABELS,
    label: "うぐいすネット",
    url: "https://www.yoyaku.city.ota.tokyo.jp/eshisetsu/menu/Welcome.cgi",
    scraped: true,
    maintenanceWindowJst: [2, 5],
    reservationCycle: {
      default: {
        lottery: {
          start: { monthsBefore: 4, day: 16, time: "08:30" },
          end: { monthsBefore: 4, day: "last", exceptions: [{ month: 12, day: 28 }] },
          result: {
            monthsBefore: 3,
            day: 2,
            time: "08:30",
            exceptions: [{ month: 1, day: 4 }],
          },
        },
        firstComeStart: { monthsBefore: 3, day: 9, time: "08:30" },
        note: "集会施設の日程",
        sourceUrl:
          "https://www.city.ota.tokyo.jp/shisetsu/uguisunet_annai/music_studio.files/syuukaisiseturiyounonagare.pdf",
        checkedAt: "2026-12-18",
      },
      byRoomKind: { hall: null },
      byInstitution: {
        "c9631780-1ef7-4851-91a1-96323db6fcfb": null,
        "a894a208-197f-41f9-bc86-01506b25392f": null,
        "b7dc8861-de30-4471-a244-894d21f3773e": null,
        "81f1fb54-054e-48ae-b833-6f5d5d30f8a8": null,
        "f7655848-1ff3-4a27-919c-2c2ba60b0114": null,
        "8f4102a6-8c0c-4b81-ae2e-7147857f27af": null,
        "a0fc7581-2b9e-4a40-94c9-ccc4839579f2": null,
        "c8c2e05d-e094-447c-a39c-ab0669e7996f": null,
        "2261cc92-d02d-49ed-8b4b-5c2d1ebce819": null,
        "ff12409b-4497-4afd-bba1-80495e0268ce": null,
        "de182661-ee8f-4297-9a83-4e647079ab02": null,
        "fb1963d5-a363-454a-b1e6-e2a8bdf8222f": null,
        "33749ca1-dff9-49ce-a0a4-6a7a87887fcd": null,
        "3f07c79f-b664-4488-8882-593c0c389ed4": null,
        "34811088-ccd0-41bc-991c-5787960cf7d0": null,
      },
    },
    eligibility: {
      default: {
        lottery: {
          outsiders: "limited",
          detail:
            "区外登録でも申し込めるが、同じコマで区内登録の申込と競合すると区内登録が優先される",
        },
        firstCome: {
          outsiders: "allowed",
          detail: "区外登録でも先着で予約できる",
        },
        registration:
          "うぐいすネット受付窓口で個人登録（3年有効）。区内在勤・在学の人は証明書類で区内登録になる。減免・優先団体には団体登録（2年有効）がある",
        note: "集会施設（文化センターと一部の集会施設を除く）の条件。区外登録では使えない施設がある",
        sourceUrl:
          "https://www.city.ota.tokyo.jp/shisetsu/uguisunet_annai/music_studio.files/syuukaisiseturiyounonagare.pdf",
        checkedAt: "2026-12-18",
        relatedUrls: ["https://www.city.ota.tokyo.jp/shisetsu/uguisunet_annai/ugu.html"],
      },
      byRoomKind: { hall: null },
    },
  },
  "tokyo-suginami": {
    key: "tokyo-suginami",
    municipality: "MUNICIPALITY_SUGINAMI",
    ...SUGINAMI_LABELS,
    label: "杉並区施設予約システム",
    url: "https://www.shisetsuyoyaku.city.suginami.tokyo.jp/user/Home",
    scraped: false,
  },
  "tokyo-suginami-koukaidou": {
    key: "tokyo-suginami-koukaidou",
    municipality: "MUNICIPALITY_SUGINAMI",
    ...SUGINAMI_KOUKAIDOU_LABELS,
    label: "杉並公会堂施設予約システム",
    url: "https://k3.p-kashikan.jp/suginamikoukaidou/",
    scraped: true,
    scraperViaJpProxy: true,
  },
  "tokyo-nakano": {
    key: "tokyo-nakano",
    municipality: "MUNICIPALITY_NAKANO",
    ...NAKANO_LABELS,
    label: "中野区施設予約システム",
    url: "https://www3.11489.jp/nakano/user/Home",
    scraped: false,
  },
  "tokyo-chuo": {
    key: "tokyo-chuo",
    municipality: "MUNICIPALITY_CHUO",
    ...CHUO_LABELS,
    label: "中央区施設予約システム",
    url: "https://chuo-yoyaku.openreaf02.jp/",
    scraped: true,
    reservationCycle: {
      default: {
        lottery: {
          start: { monthsBefore: 2, day: 1, time: "07:00" },
          end: { monthsBefore: 2, day: 10, time: "21:00" },
          result: { monthsBefore: 2, day: 12, time: "13:00" },
        },
        firstComeStart: {
          monthsBefore: 1,
          day: 2,
          time: "13:00",
          exceptions: [{ month: 1, day: 5 }],
        },
        note: "社会教育会館の集会施設の日程。抽選は社会教育関係登録団体のみ",
        sourceUrl: "https://chuo-shakyo.jp/guide/pre-order-lottery",
        checkedAt: "2026-12-18",
      },
      byRoomKind: {
        hall: {
          lottery: {
            start: { monthsBefore: 6, day: 1, exceptions: [{ month: 1, day: 4 }] },
            end: { monthsBefore: 6, day: 1, exceptions: [{ month: 1, day: 4 }] },
            result: { monthsBefore: 6, day: 1, exceptions: [{ month: 1, day: 4 }] },
          },
          firstComeStart: {
            monthsBefore: 6,
            day: 2,
            time: "13:00",
            exceptions: [{ month: 1, day: 5 }],
          },
          note: "ホール全体利用の日程。抽選は各会館に集まって行う抽選会",
          sourceUrl: "https://chuo-shakyo.jp/guide/pre-order-lottery",
          checkedAt: "2026-12-18",
        },
      },
      byInstitution: {
        "5c73ce5e-d414-42ef-b58a-597ca5820001": null,
        "150750fa-0f55-405f-8a2b-fbfb61078d8b": null,
      },
    },
    eligibility: {
      default: {
        lottery: {
          outsiders: "limited",
          detail:
            "抽選に出られるのは社会教育関係登録団体だけ。登録の構成要件は公開されておらず、窓口で確かめる",
        },
        firstCome: {
          outsiders: "allowed",
          detail:
            "区外の団体も一般登録団体として登録でき、利用月の前月の2日（1月は5日）13:00から先着で申し込める",
        },
        registration: "一般登録団体は各社会教育会館の窓口で、申請書と本人確認書類を出して登録する",
        note: "社会教育会館の集会施設の条件",
        sourceUrl: "https://chuo-shakyo.jp/guide/usage",
        checkedAt: "2026-12-18",
      },
      byRoomKind: {
        hall: {
          lottery: {
            outsiders: "limited",
            detail: "抽選会に出られるのは社会教育関係登録団体だけ",
          },
          firstCome: {
            outsiders: "allowed",
            detail:
              "区外の団体も一般登録団体として、ホール全体利用は利用月の6か月前の2日（1月は5日）13:00から先着で申し込める",
          },
          registration:
            "一般登録団体は各社会教育会館の窓口で、申請書と本人確認書類を出して登録する",
          note: "ホール全体利用の条件",
          sourceUrl: "https://chuo-shakyo.jp/guide/usage",
          checkedAt: "2026-12-18",
        },
      },
    },
  },
  "tokyo-shinagawa": {
    key: "tokyo-shinagawa",
    municipality: "MUNICIPALITY_SHINAGAWA",
    ...SHINAGAWA_LABELS,
    label: "品川区施設予約システム",
    url: "https://www.cm9.eprs.jp/shinagawa/web/",
    scraped: true,
  },
  "tokyo-shinjuku": {
    key: "tokyo-shinjuku",
    municipality: "MUNICIPALITY_SHINJUKU",
    ...SHINJUKU_LABELS,
    label: "新宿区施設予約システム",
    url: "https://www.shinjuku.eprs.jp/chiiki/web/",
    scraped: true,
  },
  "tokyo-shinjuku-regasu": {
    key: "tokyo-shinjuku-regasu",
    municipality: "MUNICIPALITY_SHINJUKU",
    ...SHINJUKU_LABELS,
    label: "新宿未来創造財団 施設予約システム",
    url: "https://www.shinjuku.eprs.jp/regasu/web/",
    scraped: true,
  },
  "tokyo-meguro": {
    key: "tokyo-meguro",
    municipality: "MUNICIPALITY_MEGURO",
    ...MEGURO_LABELS,
    label: "目黒区施設予約システム",
    url: "https://resv.city.meguro.tokyo.jp/Web/Home/WgR_ModeSelect",
    scraped: true,
    reservationCycle: {
      default: MEGURO_COMMUNITY_ROOM_CYCLE,
      byRoomKind: { hall: null },
      byInstitution: {
        "e5fe651b-f705-4b6b-8f3c-bad40ff6a2c2": null,
        "234b27d8-5738-47b0-911a-66a398a3f89e": null,
        "8b8cf630-1f25-442d-b87a-78ca14651b4e": null,
        "23740827-300c-4a8c-993a-6a14c4533cc9": null,
        "e07d0beb-80c6-4104-807f-cd5ff410cc9b": null,
        "9893cc29-5607-46ad-a323-9085de7f509d": {
          ...MEGURO_COMMUNITY_ROOM_CYCLE,
          note: "中小企業センターの日程。先着は登録団体（区民団体）から始まり、一般団体は2か月前の1日から、すべての団体は1か月前の1日から",
          sourceUrl:
            "https://www.city.meguro.tokyo.jp/sangyoukeizai/kusei/onlineservice/chushokigyo.html",
        },
      },
    },
    eligibility: {
      default: {
        lottery: {
          outsiders: "limited",
          detail: "抽選と優先空き申し込みは登録団体（区民団体）だけ",
        },
        firstCome: {
          outsiders: "allowed",
          detail:
            "区外の団体（その他団体）も、すべての団体の空き申し込み期間（利用月の1か月前の1日から）に申し込める",
        },
        registration:
          "誰でも利用者登録できる。登録団体・一般団体（区民団体）は、代表者が区内在住・在勤・在学の16歳以上で、構成員の半数以上が区内在住・在勤・在学",
        note: "コミュニティルームの条件",
        sourceUrl: "https://www.city.meguro.tokyo.jp/toubu/kusei/onlineservice/touroku.html",
        checkedAt: "2026-12-18",
        relatedUrls: [
          "https://www.city.meguro.tokyo.jp/toubu/kusei/onlineservice/communityroom.html",
        ],
      },
      byRoomKind: { hall: null },
    },
  },
  "tokyo-setagaya": {
    key: "tokyo-setagaya",
    municipality: "MUNICIPALITY_SETAGAYA",
    ...SETAGAYA_LABELS,
    label: "せたがやiちば",
    url: "https://setagaya.keyakinet.net/Web/Home",
    scraped: true,
    reservationCycle: {
      default: {
        lottery: {
          start: { monthsBefore: 2, day: 1 },
          end: { monthsBefore: 2, day: 4 },
          result: { monthsBefore: 2, day: 5 },
        },
        firstComeStart: { monthsBefore: 2, day: 6, time: "12:00" },
        note: "集会施設の日程。区内在勤・在学者の団体の空き施設予約は12日 12:00から",
        sourceUrl: "https://www.city.setagaya.lg.jp/01111/8110.html",
        checkedAt: "2026-12-18",
      },
      byRoomKind: { hall: null },
    },
    eligibility: {
      default: {
        lottery: {
          outsiders: "limited",
          detail: "抽選に申し込めるのは構成員の半数以上が区内在住の団体だけ",
        },
        firstCome: {
          outsiders: "limited",
          detail: "区内在住者の団体は6日 12:00から、区内在勤・在学者の団体は12日 12:00から",
        },
        registration:
          "5人以上で、構成員の半数以上が区内在住・在勤・在学、代表者は原則区内在住。新規登録料1,500円（2年有効）。オンラインでも申請できる",
        note: "集会施設の条件",
        sourceUrl: "https://www.city.setagaya.lg.jp/documents/8107/riyo_annai_ver19.pdf",
        checkedAt: "2026-12-18",
      },
      byRoomKind: { hall: null },
    },
  },
  "tokyo-minato": {
    key: "tokyo-minato",
    municipality: "MUNICIPALITY_MINATO",
    ...MINATO_LABELS,
    label: "港区施設予約システム",
    url: "https://web101.rsv.ws-scs.jp/web/",
    scraped: true,
  },
  "tokyo-adachi": {
    key: "tokyo-adachi",
    municipality: "MUNICIPALITY_ADACHI",
    ...ADACHI_LABELS,
    label: "足立区施設予約システム",
    url: "https://k5.p-kashikan.jp/adachi-ku/",
    scraped: true,
    scraperViaJpProxy: true,
  },
  "tokyo-adachi-1010": {
    key: "tokyo-adachi-1010",
    municipality: "MUNICIPALITY_ADACHI",
    ...ADACHI_LABELS,
    label: "シアター1010",
    url: "https://theatre1010.com/Client/ReservationCalendar.aspx",
    scraped: true,
  },
  "tokyo-katsushika": {
    key: "tokyo-katsushika",
    municipality: "MUNICIPALITY_KATSUSHIKA",
    ...KATSUSHIKA_LABELS,
    label: "葛飾区施設予約システム",
    url: "https://rsv.shisetsu.city.katsushika.lg.jp/katsushika/web/",
    scraped: true,
    maintenanceWindowJst: [0, 7],
  },
  "tokyo-katsushika-symphony-hills": {
    key: "tokyo-katsushika-symphony-hills",
    municipality: "MUNICIPALITY_KATSUSHIKA",
    ...KATSUSHIKA_LABELS,
    label: "かつしかシンフォニーヒルズ・リリオホール",
    url: "https://reserve.aserv.jp/k-mil/",
    scraped: true,
    scraperViaJpProxy: true,
    maintenanceWindowJst: [0, 8, "thu"],
  },
  "tokyo-itabashi": {
    key: "tokyo-itabashi",
    municipality: "MUNICIPALITY_ITABASHI",
    ...ITABASHI_LABELS,
    label: "ITA-リザーブ",
    url: "https://www.itabashi-shisetsu-yoyaku.jp/eshisetsu/menu/Welcome.cgi",
    scraped: true,
    maintenanceWindowJst: [2, 5],
  },
  "tokyo-taito": {
    key: "tokyo-taito",
    municipality: "MUNICIPALITY_TAITO",
    ...TAITO_LABELS,
    label: "台東区公共施設予約システム",
    url: "https://shisetsu.city.taito.lg.jp/",
    scraped: true,
    scraperViaJpProxy: true,
  },
  "kanagawa-kawasaki": {
    key: "kanagawa-kawasaki",
    municipality: "MUNICIPALITY_KAWASAKI",
    ...KAWASAKI_LABELS,
    label: "ふれあいネット",
    url: "https://www.fureai-net.city.kawasaki.jp/web/index.jsp",
    scraped: true,
    reservationCycle: {
      default: {
        lottery: {
          start: { monthsBefore: 4, day: 17 },
          end: { monthsBefore: 4, day: 23 },
          result: { monthsBefore: 4, day: 24 },
        },
        firstComeStart: { monthsBefore: 4, day: 29 },
        note: "市民館の会議室・教養室の日程",
        sourceUrl: "https://www.city.kawasaki.jp/miyamae/category/117-11-3-1-0-0-0-0-0-0.html",
        checkedAt: "2026-12-18",
      },
      byRoomKind: { hall: null },
      byInstitution: {
        "9b0b3477-ca32-4ad1-999f-58895af4f861": null,
        "93d9923d-7d14-47cf-94d7-053721abcc03": null,
        "9e004269-c29b-43e5-a627-163abf8ea84d": null,
        "10cd355e-dc6b-489b-998f-483ee1114fcd": null,
        "9ba71326-649e-4b64-b2ed-01ccb078f4ca": null,
        "6234be01-1948-4e90-b925-cf435ada3ed4": null,
        "41d7836d-29bd-4584-a3d8-e6758448aea8": null,
        "552463fd-d3ce-4113-806e-06cdecbfd84e": null,
        "50e98efb-8841-47bb-b5b3-44cf4753239f": null,
        "e6c383c3-8171-48c3-8c27-95230fc258b6": null,
        "3f671dfd-6511-4653-adfd-c548772a7dcb": null,
      },
    },
    eligibility: {
      default: {
        lottery: {
          outsiders: "denied",
          detail: "抽選に申し込めるのは市内個人登録（在住・在勤・在学）の人だけ",
        },
        firstCome: {
          outsiders: "allowed",
          detail: "抽選確定後の空き施設は市外の人も予約できる",
        },
        registration:
          "令和9年7月利用分の抽選から、市民館の体育室など一部の部屋は「抽選参加グループ」の登録が要る。5名以上で、代表者と構成員の半数以上が市内個人登録。市民館の窓口に全員の自筆署名の申請書を出す",
        note: "団体登録は令和4年3月末で廃止された",
        sourceUrl: "https://www.city.kawasaki.jp/templates/faq/250/0000012131.html",
        checkedAt: "2026-12-18",
        relatedUrls: ["https://www.city.kawasaki.jp/880/page/0000190582.html"],
      },
      byRoomKind: { hall: null },
    },
  },
  "kanagawa-kawasaki-jichi": {
    key: "kanagawa-kawasaki-jichi",
    municipality: "MUNICIPALITY_KAWASAKI",
    ...KAWASAKI_LABELS,
    label: "川崎市総合自治会館",
    url: "https://www.reserve1.jp/studio/member/VisitorLogin.php",
    scraped: true,
  },
} as const satisfies Record<string, ReservationSystemConfig>;

export type ReservationSystemKey = keyof typeof RESERVATION_SYSTEMS;

export function getReservationSystem(key: string): ReservationSystemConfig | undefined {
  return Object.hasOwn(RESERVATION_SYSTEMS, key)
    ? RESERVATION_SYSTEMS[key as ReservationSystemKey]
    : undefined;
}

export function getMunicipalityBySlug(slug: string): MunicipalityConfig | undefined {
  return Object.values(MUNICIPALITIES).find((m) => m.slug === slug);
}

export function getAllMunicipalityTargets(): string[] {
  return Object.values(MUNICIPALITIES).map((m) => `${m.prefecture}-${m.slug}`);
}

export function getScraperTargets(): string[] {
  return Object.values<ReservationSystemConfig>(RESERVATION_SYSTEMS)
    .filter((s) => s.scraped)
    .map((s) => s.key);
}

export function getPrimaryReservationSystem(
  municipality: string
): ReservationSystemConfig | undefined {
  if (!Object.hasOwn(MUNICIPALITIES, municipality)) return undefined;
  const m = MUNICIPALITIES[municipality as MunicipalityKey];
  return getReservationSystem(`${m.prefecture}-${m.slug}`);
}

// 予約システムを持たない手動登録の建物の部屋も料金を出すので、自治体と同名の予約システムに落とす
export function getReservationLabels(
  reservationSystem: string | null | undefined,
  municipality: string
): ReservationLabels | undefined {
  return (
    (reservationSystem ? getReservationSystem(reservationSystem) : undefined) ??
    getPrimaryReservationSystem(municipality)
  );
}

export function getBandDivisions(
  labels: ReservationLabels | undefined,
  band: VacancyBand
): string[] {
  const name = `RESERVATION_DIVISION_${band.toUpperCase()}`;
  return [name, `${name}_ONE`, `${name}_TWO`, ...(labels?.divisionBands?.[band] ?? [])];
}

export function getMunicipalityKeyByScraperTarget(target: string): MunicipalityKey | undefined {
  return getReservationSystem(target)?.municipality;
}
