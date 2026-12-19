import type { Building, Hall, Institution } from "./types.ts";

// 大文字も文字クラスに含める。i フラグは MCP ツールの JSON Schema の pattern に載らない
export const ID_PATTERN =
  "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
export const ID_RE = new RegExp(`^${ID_PATTERN}$`);
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// Workers Free の CPU / D1 バインド上限に余裕を持たせる
export const MAX_RESERVATION_ROWS = 500;

export interface PageInfo {
  hasNextPage: boolean;
  endCursor: string | null;
}

export interface Page<T> {
  items: T[];
  pageInfo: PageInfo;
}

type InstitutionWithBuilding = Institution & {
  prefecture: string;
  municipality: string;
  building: string;
  building_kana: string;
  building_system_name: string;
  address: string;
};

export type InstitutionSummary = Pick<
  InstitutionWithBuilding,
  | "id"
  | "building_id"
  | "municipality"
  | "building"
  | "institution"
  | "institution_size"
  | "is_available_strings"
  | "is_available_woodwind"
  | "is_available_brass"
  | "is_available_percussion"
  | "is_available_practice"
  | "is_equipped_music_stand"
  | "is_equipped_piano"
> & { updated_at: string };

export type InstitutionDetail = InstitutionWithBuilding & {
  hall: Hall | null;
  reservation_system: string | null;
  updated_at: string;
};

export type BuildingDto = Building & { updated_at: string };

export type BuildingDetail = BuildingDto & { institutions: InstitutionSummary[] };

/** updated_at は取得時刻ではなく最終変化時刻（取得時刻は ScrapeRun） */
export interface ReservationDto {
  institution_id: string;
  date: string; // YYYY-MM-DD
  reservation: Record<string, string>;
  is_holiday: boolean;
  is_morning_vacant: boolean;
  is_afternoon_vacant: boolean;
  is_evening_vacant: boolean;
  is_morning_newly_vacant: boolean;
  is_afternoon_newly_vacant: boolean;
  is_evening_newly_vacant: boolean;
  newly_vacant_divisions: string[]; // RESERVATION_DIVISION_*
  updated_at: string;
}

export interface ReservationSearchHit {
  reservation: ReservationDto;
  institution: Pick<
    InstitutionWithBuilding,
    | "id"
    | "building_id"
    | "municipality"
    | "building"
    | "institution"
    | "institution_size"
    | "division_labels"
  > & { reservation_system: string | null };
}

/** 導出値と JOIN 結果を持たない。parity 突合は institution_id / date / reservation しか見ない */
export interface ReservationExportRow {
  institution_id: string;
  date: string; // YYYY-MM-DD
  reservation: Record<string, string>;
}

export interface Holiday {
  date: string; // YYYY-MM-DD
  name: string;
}

export interface ScrapeRun {
  reservation_system: string;
  municipality: string; // MUNICIPALITY_*
  fetched_at: string; // ISO 8601
}

/** is_holiday / 空き 3 フラグは送らない（前者はクエリ時導出、後者は D1 の生成列） */
export interface UpsertReservationsRequest {
  reservationSystem?: string;
  /** reservationSystem を送らない旧クライアント用。自治体の主の予約システムとして記録する */
  municipality?: string; // MUNICIPALITY_*
  runId: string; // GitHub run id またはローカル実行のタイムスタンプ
  rows: {
    institution_id: string;
    date: string;
    reservation: Record<string, string>;
  }[];
}

export interface UpsertResponse {
  received: number;
  rowsWritten: number;
  deferred: boolean;
}

// exactOptionalPropertyTypes 下でパーサの `T | undefined` をそのまま渡せるよう、明示的に `| undefined`
export interface InstitutionsQueryParams {
  municipality?: string[] | undefined;
  buildingId?: string | undefined;
  reservationSystem?: string[] | undefined;
  isAvailableStrings?: boolean | undefined;
  isAvailableWoodwind?: boolean | undefined;
  isAvailableBrass?: boolean | undefined;
  isAvailablePercussion?: boolean | undefined;
  institutionSizes?: string[] | undefined;
  /** 練習に貸さない部屋は外す */
  minCapacity?: number | undefined;
  minSeats?: number | undefined;
  limit?: number | undefined;
  cursor?: string | undefined;
  /** true なら全列（InstitutionDetail）を返す */
  detail?: boolean | undefined;
}

export interface BuildingsQueryParams {
  municipality?: string[] | undefined;
  reservationSystem?: string[] | undefined;
  limit?: number | undefined;
  cursor?: string | undefined;
}

export interface ReservationSearchQueryParams {
  municipality?: string[] | undefined;
  buildingId?: string | undefined;
  reservationSystem?: string[] | undefined;
  startDate: string; // YYYY-MM-DD
  endDate: string;
  isHoliday?: boolean | undefined;
  isMorningVacant?: boolean | undefined;
  isAfternoonVacant?: boolean | undefined;
  isEveningVacant?: boolean | undefined;
  isAvailableStrings?: boolean | undefined;
  isAvailableWoodwind?: boolean | undefined;
  isAvailableBrass?: boolean | undefined;
  isAvailablePercussion?: boolean | undefined;
  institutionSizes?: string[] | undefined;
  /** 練習に貸さない部屋は外す */
  minCapacity?: number | undefined;
  minSeats?: number | undefined;
  limit?: number | undefined;
  cursor?: string | undefined;
}

export const NOTIFICATION_DIVISIONS = ["morning", "afternoon", "evening"] as const;
export type NotificationDivision = (typeof NOTIFICATION_DIVISIONS)[number];
export const MAX_NOTIFICATION_RULES = 10;

/** weekdays は 0=日〜6=土。空配列は全曜日、divisions の空配列は全時間帯 */
export interface NotificationRule {
  municipality: string; // MUNICIPALITY_*
  institution_id: string | null;
  weekdays: number[];
  divisions: NotificationDivision[];
}

export interface NotificationRules {
  items: NotificationRule[];
}
