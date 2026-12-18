import {
  AvailabilityDivision,
  DATE_RE,
  EquipmentDivision,
  FeeDivision,
  ID_RE,
  InstitutionSize,
  MUNICIPALITY_KEYS,
  NOTIFICATION_DIVISIONS,
  RESERVATION_SYSTEMS,
  ReservationDivision,
  ReservationStatus,
  type Building,
  type Hall,
  type Holiday,
  type Institution,
  type NotificationRule,
  type UpsertReservationsRequest,
  type UsageFeeEntry,
} from "@shisetsu-viewer/shared";

type Check = (value: unknown) => boolean;
type Schema<T> = { readonly [K in keyof T]-?: Check };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isString: Check = (value) => typeof value === "string";
const isNumber: Check = (value) => typeof value === "number" && Number.isFinite(value);
const isPositiveInteger: Check = (value) => Number.isInteger(value) && (value as number) > 0;
const nullable =
  (check: Check): Check =>
  (value) =>
    value === undefined || value === null || check(value);
const matches =
  (re: RegExp): Check =>
  (value) =>
    typeof value === "string" && re.test(value);
const oneOf = (values: readonly string[]): Check => {
  const allowed = new Set<unknown>(values);
  return (value) => allowed.has(value);
};
const arrayOf =
  (item: Check): Check =>
  (value) =>
    Array.isArray(value) && value.every(item);
const recordOf =
  (key: Check, item: Check): Check =>
  (value) =>
    isObject(value) && Object.entries(value).every(([k, v]) => key(k) && item(v));
const shape =
  <T>(schema: Schema<T>): Check =>
  (value) =>
    isObject(value) && invalidField(value, schema) === undefined;

function invalidField<T>(row: Record<string, unknown>, schema: Schema<T>): string | undefined {
  return Object.entries<Check>(schema).find(([key, check]) => !check(row[key]))?.[0];
}

const id = matches(ID_RE);
const date = matches(DATE_RE);
const reservationDivision = oneOf(Object.values(ReservationDivision));
const feeDivision = oneOf(Object.values(FeeDivision));
const availability = oneOf(Object.values(AvailabilityDivision));
const equipment = oneOf(Object.values(EquipmentDivision));
const usageFees = arrayOf(shape<UsageFeeEntry>({ division: feeDivision, fee: isNumber }));

export const RESERVATION_ROW: Schema<UpsertReservationsRequest["rows"][number]> = {
  institution_id: id,
  date,
  reservation: recordOf(reservationDivision, oneOf(Object.values(ReservationStatus))),
};

const HALL: Schema<Hall> = {
  seats: isPositiveInteger,
  stage_width: nullable(isNumber),
  stage_depth: nullable(isNumber),
  is_equipped_acoustic_shell: equipment,
  piano: isString,
  dressing_rooms: nullable(isPositiveInteger),
  is_equipped_loading_dock: equipment,
};

export const INSTITUTION_ROW: Schema<Institution> = {
  id,
  building_id: id,
  institution: isString,
  institution_kana: isString,
  institution_system_name: isString,
  capacity: nullable(isNumber),
  area: nullable(isNumber),
  institution_size: oneOf(Object.values(InstitutionSize)),
  // 欠けた JSON 列は upsert が既定値で埋めるので、省略は不正にしない
  fee_divisions: nullable(arrayOf(feeDivision)),
  weekday_usage_fee: nullable(usageFees),
  holiday_usage_fee: nullable(usageFees),
  is_available_strings: availability,
  is_available_woodwind: availability,
  is_available_brass: availability,
  is_available_percussion: availability,
  is_available_practice: availability,
  is_equipped_music_stand: equipment,
  is_equipped_piano: equipment,
  website_url: isString,
  layout_image_url: isString,
  lottery_period: isString,
  note: isString,
  division_labels: nullable(recordOf(reservationDivision, isString)),
  hall: nullable(shape<Hall>(HALL)),
};

export const BUILDING_ROW: Schema<Building> = {
  id,
  prefecture: isString,
  municipality: oneOf(MUNICIPALITY_KEYS),
  name: isString,
  kana: isString,
  system_name: isString,
  address: isString,
  reservation_system: nullable(oneOf(Object.keys(RESERVATION_SYSTEMS))),
};

export const HOLIDAY_ROW: Schema<Holiday> = {
  date,
  name: isString,
};

export function parseRows<T>(
  rows: readonly unknown[],
  schema: Schema<T>
): { rows: T[] } | { error: string } {
  for (const [index, row] of rows.entries()) {
    if (!isObject(row)) return { error: `invalid row ${index}: not an object` };
    const field = invalidField(row, schema);
    if (field !== undefined) return { error: `invalid row ${index}: ${field}` };
  }
  return { rows: rows as T[] };
}

const weekday: Check = (value) =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 6;

export const NOTIFICATION_RULE: Schema<NotificationRule> = {
  municipality: oneOf(MUNICIPALITY_KEYS),
  institution_id: nullable(id),
  weekdays: arrayOf(weekday),
  divisions: arrayOf(oneOf(NOTIFICATION_DIVISIONS)),
};

export function normalizeNotificationRule(rule: NotificationRule): NotificationRule {
  return {
    municipality: rule.municipality,
    institution_id: rule.institution_id ?? null,
    weekdays: [...new Set(rule.weekdays)].sort(),
    divisions: NOTIFICATION_DIVISIONS.filter((d) => rule.divisions.includes(d)),
  };
}
