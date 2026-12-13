import type {
  ReservationDto,
  ReservationSearchHit,
  ReservationSearchQueryParams,
  ScrapeRun,
} from "@shisetsu-viewer/shared";
import { addMonths, format, isAfter, isBefore, isSameDay } from "date-fns";

import { ReservationDivision } from "../constants/enums";
import {
  getMunicipalitiesFromUrlParam,
  getReservationDivisionLabel,
  getReservationStatusLabel,
  type LabelSource,
  RESERVATION_MUNICIPALITIES,
} from "./municipality";
import {
  BRASS,
  PERCUSSION,
  STRINGS,
  WOODWIND,
  getAvailableInstrumentFromUrlParam,
  getInstitutionSizeFromUrlParam,
  toInstitutionSizeParam,
} from "./search";

const RESERVATION_DIVISION_ORDER = {
  [ReservationDivision.INVALID]: 0,
  [ReservationDivision.MORNING]: 1,
  [ReservationDivision.MORNING_ONE]: 2,
  [ReservationDivision.MORNING_TWO]: 3,
  [ReservationDivision.AFTERNOON]: 4,
  [ReservationDivision.AFTERNOON_ONE]: 5,
  [ReservationDivision.AFTERNOON_TWO]: 6,
  [ReservationDivision.EVENING]: 7,
  [ReservationDivision.EVENING_ONE]: 8,
  [ReservationDivision.EVENING_TWO]: 9,
  [ReservationDivision.DIVISION_1]: 10,
  [ReservationDivision.DIVISION_2]: 11,
  [ReservationDivision.DIVISION_3]: 12,
  [ReservationDivision.DIVISION_4]: 13,
  [ReservationDivision.DIVISION_5]: 14,
  [ReservationDivision.DIVISION_6]: 15,
  [ReservationDivision.DIVISION_7]: 16,
  [ReservationDivision.DIVISION_8]: 17,
  [ReservationDivision.DIVISION_9]: 18,
  [ReservationDivision.DIVISION_10]: 19,
  [ReservationDivision.DIVISION_11]: 20,
  [ReservationDivision.DIVISION_12]: 21,
  [ReservationDivision.DIVISION_13]: 22,
  [ReservationDivision.DIVISION_14]: 23,
  [ReservationDivision.DIVISION_15]: 24,
  [ReservationDivision.DIVISION_16]: 25,
  [ReservationDivision.DIVISION_17]: 26,
  [ReservationDivision.DIVISION_18]: 27,
  [ReservationDivision.DIVISION_19]: 28,
  [ReservationDivision.DIVISION_20]: 29,
  [ReservationDivision.DIVISION_21]: 30,
  [ReservationDivision.DIVISION_22]: 31,
  [ReservationDivision.DIVISION_23]: 32,
  [ReservationDivision.DIVISION_24]: 33,
  [ReservationDivision.DIVISION_25]: 34,
  [ReservationDivision.DIVISION_26]: 35,
  [ReservationDivision.DIVISION_27]: 36,
  [ReservationDivision.DIVISION_28]: 37,
  [ReservationDivision.DIVISION_29]: 38,
  [ReservationDivision.DIVISION_30]: 39,
};

type ReservationDivisionKey = keyof typeof RESERVATION_DIVISION_ORDER;

export const sortByReservationDivision = (obj: Record<string, string>): [string, string][] => {
  return Object.entries(obj).sort(
    ([a], [b]) =>
      RESERVATION_DIVISION_ORDER[a as ReservationDivisionKey] -
      RESERVATION_DIVISION_ORDER[b as ReservationDivisionKey]
  );
};

export const getNewlyVacantDivisions = (
  reservation: Pick<
    ReservationDto,
    "is_morning_newly_vacant" | "is_afternoon_newly_vacant" | "is_evening_newly_vacant"
  >
): Set<string> => {
  const divisions: string[] = [];
  if (reservation.is_morning_newly_vacant) {
    divisions.push(
      ReservationDivision.MORNING,
      ReservationDivision.MORNING_ONE,
      ReservationDivision.MORNING_TWO
    );
  }
  if (reservation.is_afternoon_newly_vacant) {
    divisions.push(
      ReservationDivision.AFTERNOON,
      ReservationDivision.AFTERNOON_ONE,
      ReservationDivision.AFTERNOON_TWO
    );
  }
  if (reservation.is_evening_newly_vacant) {
    divisions.push(
      ReservationDivision.EVENING,
      ReservationDivision.EVENING_ONE,
      ReservationDivision.EVENING_TWO
    );
  }
  return new Set(divisions);
};

export const findFetchedAt = (
  scrapeRuns: ScrapeRun[],
  reservationSystem: string | null | undefined
): string | undefined =>
  reservationSystem
    ? scrapeRuns.find((r) => r.reservation_system === reservationSystem)?.fetched_at
    : undefined;

export type ReservationSearchRow = ReservationSearchHit & {
  id: string;
  fetched_at: string | undefined;
  [key: string]: unknown;
};

export const withFetchedAt = (
  hits: ReservationSearchHit[],
  scrapeRuns: ScrapeRun[],
  reservationSystemOf: (hit: ReservationSearchHit) => string | null
): ReservationSearchRow[] =>
  hits.map((hit) => ({
    id: `${hit.institution.id}_${hit.reservation.date}`,
    fetched_at: findFetchedAt(scrapeRuns, reservationSystemOf(hit)),
    ...hit,
  }));

export const formatReservationMap = (
  source: LabelSource | undefined,
  obj: Record<string, string> | undefined
): string => {
  if (!source || !obj) {
    return "";
  }
  const sorted = sortByReservationDivision(obj);
  const parts = Array.from({ length: Math.ceil(sorted.length / 3) }, () => sorted.splice(0, 3));

  return parts
    .map((part) =>
      part
        .map(([division, status]) =>
          [
            getReservationDivisionLabel(source, division),
            getReservationStatusLabel(source, status),
          ].join(": ")
        )
        .join(" ")
    )
    .join("\n");
};

const IS_ONLY_MORNING_VACANT = "m";
const IS_ONLY_AFTERNOON_VACANT = "a";
const IS_ONLY_EVENING_VACANT = "e";
const IS_ONLY_HOLIDAY = "h";

export const RESERVATION_SEARCH_FILTER_MAP = {
  [IS_ONLY_MORNING_VACANT]: "午前空き",
  [IS_ONLY_AFTERNOON_VACANT]: "午後空き",
  [IS_ONLY_EVENING_VACANT]: "夜間空き",
  [IS_ONLY_HOLIDAY]: "土日祝のみ",
} as const;

const ReservationSearchFilters = [
  IS_ONLY_MORNING_VACANT,
  IS_ONLY_AFTERNOON_VACANT,
  IS_ONLY_EVENING_VACANT,
  IS_ONLY_HOLIDAY,
] as const;

export type ReservationSearchFilter = (typeof ReservationSearchFilters)[number];

export const getReservationSearchFilterFromUrlParam = (
  filters: (string | null)[] | null | undefined
): ReservationSearchFilter[] => {
  return (filters ?? []).filter((filter) =>
    ReservationSearchFilters.some((f) => f === filter)
  ) as ReservationSearchFilter[];
};

type ReservationSearchParams = {
  municipalities: ReturnType<typeof getMunicipalitiesFromUrlParam>;
  startDate: Date;
  endDate: Date;
  filter: ReturnType<typeof getReservationSearchFilterFromUrlParam>;
  availableInstruments: ReturnType<typeof getAvailableInstrumentFromUrlParam>;
  institutionSizes: ReturnType<typeof getInstitutionSizeFromUrlParam>;
  minCapacity?: number | undefined;
  minSeats?: number | undefined;
};

export const toReservationSearchParams = (
  m: (string | null)[] | null | undefined,
  df: Date | null | undefined,
  dt: Date | null | undefined,
  f: (string | null)[] | null | undefined,
  a: (string | null)[] | null | undefined,
  i: (string | null)[] | null | undefined,
  minDate: Date,
  maxDate: Date,
  c?: number | null,
  s?: number | null
): ReservationSearchParams => {
  return {
    municipalities: getMunicipalitiesFromUrlParam(m, RESERVATION_MUNICIPALITIES),
    startDate:
      df &&
      (isSameDay(df, minDate) || isAfter(df, minDate)) &&
      (isSameDay(df, maxDate) || isBefore(df, maxDate))
        ? df
        : minDate,
    endDate:
      dt &&
      (isSameDay(dt, minDate) || isAfter(dt, minDate)) &&
      (isSameDay(dt, maxDate) || isBefore(dt, maxDate))
        ? dt
        : addMonths(minDate, 1),
    filter: getReservationSearchFilterFromUrlParam(f),
    availableInstruments: getAvailableInstrumentFromUrlParam(a),
    institutionSizes: getInstitutionSizeFromUrlParam(i),
    minCapacity: c ?? undefined,
    minSeats: s ?? undefined,
  };
};

export const toReservationSearchQueryParams = ({
  municipalities,
  startDate,
  endDate,
  filter,
  availableInstruments,
  institutionSizes,
  minCapacity,
  minSeats,
}: ReservationSearchParams): ReservationSearchQueryParams => {
  return {
    limit: 100,
    // 全選択でも IN を送ると api が LIMIT で止まれず日付範囲を全件読む。予約除外の自治体には予約行が無い。
    municipality:
      municipalities.length === RESERVATION_MUNICIPALITIES.length ? undefined : municipalities,
    isAvailableStrings: availableInstruments.includes(STRINGS) ? true : undefined,
    isAvailableWoodwind: availableInstruments.includes(WOODWIND) ? true : undefined,
    isAvailableBrass: availableInstruments.includes(BRASS) ? true : undefined,
    isAvailablePercussion: availableInstruments.includes(PERCUSSION) ? true : undefined,
    institutionSizes: toInstitutionSizeParam(institutionSizes),
    minCapacity,
    minSeats,
    startDate: format(startDate, "yyyy-MM-dd"),
    endDate: format(endDate, "yyyy-MM-dd"),
    isHoliday: filter.includes(IS_ONLY_HOLIDAY) ? true : undefined,
    isMorningVacant: filter.includes(IS_ONLY_MORNING_VACANT) ? true : undefined,
    isAfternoonVacant: filter.includes(IS_ONLY_AFTERNOON_VACANT) ? true : undefined,
    isEveningVacant: filter.includes(IS_ONLY_EVENING_VACANT) ? true : undefined,
  };
};
