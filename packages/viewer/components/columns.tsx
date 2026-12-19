import type { InstitutionSummary } from "@shisetsu-viewer/shared";

import { AvailabilityDivisionMap, EquipmentDivisionMap, InstitutionSizeMap } from "../utils/enums";
import { formatDate, formatShortDatetime } from "../utils/format";
import { formatInstitutionName } from "../utils/institution";
import {
  formatReservationMap,
  getNewlyVacantDivisions,
  type ReservationSearchRow,
} from "../utils/reservation";
import type { Columns } from "./DataTable";
import { ReservationStatusList } from "./ReservationStatusList";

const INSTITUTION_ATTRIBUTE_COLUMNS: Columns<InstitutionSummary> = [
  {
    field: "institution_size",
    headerName: "施設サイズ",
    type: "getter",
    valueGetter: (params) => InstitutionSizeMap[params.row.institution_size] || "",
  },
  {
    field: "is_available_strings",
    headerName: "弦楽器",
    type: "getter",
    valueGetter: (params) => AvailabilityDivisionMap[params.row.is_available_strings] || "",
  },
  {
    field: "is_available_woodwind",
    headerName: "木管楽器",
    type: "getter",
    valueGetter: (params) => AvailabilityDivisionMap[params.row.is_available_woodwind] || "",
  },
  {
    field: "is_available_brass",
    headerName: "金管楽器",
    type: "getter",
    valueGetter: (params) => AvailabilityDivisionMap[params.row.is_available_brass] || "",
  },
  {
    field: "is_available_percussion",
    headerName: "打楽器",
    type: "getter",
    valueGetter: (params) => AvailabilityDivisionMap[params.row.is_available_percussion] || "",
  },
  {
    field: "is_equipped_music_stand",
    headerName: "譜面台",
    type: "getter",
    hide: true,
    valueGetter: (params) => EquipmentDivisionMap[params.row.is_equipped_music_stand] || "",
  },
  {
    field: "is_equipped_piano",
    headerName: "ピアノ",
    type: "getter",
    hide: true,
    valueGetter: (params) => EquipmentDivisionMap[params.row.is_equipped_piano] || "",
  },
  {
    field: "updated_at",
    headerName: "更新日時",
    type: "datetime",
  },
];

export const INSTITUTION_COLUMNS: Columns<InstitutionSummary> = [
  {
    field: "building_and_institution",
    headerName: "施設名",
    type: "getter",
    maxWidth: 400,
    wrap: true,
    valueGetter: (params) => formatInstitutionName(params.row),
  },
  ...INSTITUTION_ATTRIBUTE_COLUMNS,
];

export const ROOM_COLUMNS: Columns<InstitutionSummary> = [
  { field: "institution", headerName: "施設名", type: "string", maxWidth: 400, wrap: true },
  ...INSTITUTION_ATTRIBUTE_COLUMNS,
];

const DATE_COLUMN: Columns<ReservationSearchRow>[number] = {
  field: "date",
  headerName: "日付",
  type: "getter",
  valueGetter: (params) => formatDate(params.row.reservation.date),
};

const RESERVATION_STATUS_COLUMNS: Columns<ReservationSearchRow> = [
  {
    field: "reservation",
    headerName: "予約状況",
    maxWidth: 400,
    wrap: true,
    type: "getter",
    valueGetter: (params) =>
      formatReservationMap(params.row.institution, params.row.reservation.reservation),
    renderCell: (params) => (
      <ReservationStatusList
        institution={params.row.institution}
        newlyVacantDivisions={getNewlyVacantDivisions(
          params.row.institution,
          params.row.reservation
        )}
        reservation={params.row.reservation.reservation}
      />
    ),
  },
  {
    field: "fetched_at",
    headerName: "取得日時",
    type: "getter",
    valueGetter: (params) => formatShortDatetime(params.row.fetched_at),
  },
  {
    field: "updated_at",
    headerName: "更新日時",
    type: "getter",
    valueGetter: (params) => formatShortDatetime(params.row.reservation.updated_at),
  },
];

export const RESERVATION_SEARCH_COLUMNS: Columns<ReservationSearchRow> = [
  {
    field: "building_and_institution",
    headerName: "施設名",
    type: "getter",
    maxWidth: 400,
    wrap: true,
    valueGetter: (params) => formatInstitutionName(params.row.institution),
  },
  {
    field: "institution_size",
    headerName: "施設サイズ",
    type: "getter",
    valueGetter: (params) => InstitutionSizeMap[params.row.institution.institution_size] || "",
  },
  DATE_COLUMN,
  ...RESERVATION_STATUS_COLUMNS,
];

export const BUILDING_RESERVATION_COLUMNS: Columns<ReservationSearchRow> = [
  DATE_COLUMN,
  {
    field: "institution",
    headerName: "施設名",
    type: "getter",
    maxWidth: 400,
    wrap: true,
    valueGetter: (params) => params.row.institution.institution,
  },
  ...RESERVATION_STATUS_COLUMNS,
];
