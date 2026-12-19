import {
  getBandDivisions,
  getReservationSystem,
  NOTIFICATION_DIVISIONS,
  RESERVATION_SYSTEMS,
  type BuildingDetail,
  type BuildingDto,
  type BuildingsQueryParams,
  type InstitutionDetail,
  type InstitutionSummary,
  type InstitutionsQueryParams,
  type Page,
  type ReservationDto,
  type ReservationExportRow,
  type ReservationSearchHit,
  type ReservationSearchQueryParams,
  type Hall,
  type Holiday,
  type NotificationDivision,
  type NotificationRule,
  type ReservationSystemConfig,
  type ScrapeRun,
  type UsageFeeEntry,
} from "@shisetsu-viewer/shared";

import { decodeCursor, encodeCursor } from "./cursor.ts";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
// export だけ上限が大きいのは PK 順の走査でページサイズ分しか読まないため。
// search 系は ORDER BY が全件ソートを誘発しうるので 100 に据え置く
const MAX_EXPORT_LIMIT = 1000;
const AVAILABLE = "AVAILABILITY_DIVISION_AVAILABLE";
const UNAVAILABLE = "AVAILABILITY_DIVISION_UNAVAILABLE";
const VACANT = "RESERVATION_STATUS_VACANT";
const NEWLY_VACANT_WINDOW_MS = 24 * 60 * 60 * 1000;

function newlyVacantSince(): string {
  return new Date(Date.now() - NEWLY_VACANT_WINDOW_MS).toISOString();
}

function clampLimit(limit: number | undefined): number {
  if (!limit || limit < 1) return DEFAULT_LIMIT;
  return Math.min(limit, MAX_LIMIT);
}

function toBool(value: unknown): boolean {
  return value === 1 || value === "1" || value === true;
}

function parseJsonObject(value: unknown): Record<string, string> {
  if (typeof value !== "string") return {};
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

function parseJsonArray<T>(value: unknown): T[] {
  if (typeof value !== "string") return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

interface InstitutionRow {
  id: string;
  building_id: string;
  b_prefecture: string;
  b_municipality: string;
  b_name: string;
  b_kana: string;
  b_system_name: string;
  b_address: string;
  b_reservation_system: string | null;
  institution: string;
  institution_kana: string;
  institution_system_name: string;
  capacity: number | null;
  area: number | null;
  institution_size: string;
  fee_divisions: string;
  weekday_usage_fee: string;
  holiday_usage_fee: string;
  is_available_strings: string;
  is_available_woodwind: string;
  is_available_brass: string;
  is_available_percussion: string;
  is_available_practice: string;
  is_equipped_music_stand: string;
  is_equipped_piano: string;
  website_url: string;
  layout_image_url: string;
  lottery_period: string;
  note: string;
  division_labels: string;
  h_seats: number | null;
  h_stage_width: number | null;
  h_stage_depth: number | null;
  h_is_equipped_acoustic_shell: string | null;
  h_piano: string | null;
  h_dressing_rooms: number | null;
  h_is_equipped_loading_dock: string | null;
  updated_at: string;
}

function toHall(row: InstitutionRow): Hall | null {
  if (row.h_seats === null) return null;
  return {
    seats: row.h_seats,
    stage_width: row.h_stage_width,
    stage_depth: row.h_stage_depth,
    is_equipped_acoustic_shell: row.h_is_equipped_acoustic_shell ?? "",
    piano: row.h_piano ?? "",
    dressing_rooms: row.h_dressing_rooms,
    is_equipped_loading_dock: row.h_is_equipped_loading_dock ?? "",
  };
}

function toInstitutionDetail(row: InstitutionRow): InstitutionDetail {
  return {
    id: row.id,
    building_id: row.building_id,
    prefecture: row.b_prefecture,
    municipality: row.b_municipality,
    building: row.b_name,
    institution: row.institution,
    building_kana: row.b_kana,
    institution_kana: row.institution_kana,
    building_system_name: row.b_system_name,
    institution_system_name: row.institution_system_name,
    capacity: row.capacity,
    area: row.area,
    institution_size: row.institution_size,
    fee_divisions: parseJsonArray<string>(row.fee_divisions),
    weekday_usage_fee: parseJsonArray<UsageFeeEntry>(row.weekday_usage_fee),
    holiday_usage_fee: parseJsonArray<UsageFeeEntry>(row.holiday_usage_fee),
    address: row.b_address,
    is_available_strings: row.is_available_strings,
    is_available_woodwind: row.is_available_woodwind,
    is_available_brass: row.is_available_brass,
    is_available_percussion: row.is_available_percussion,
    is_available_practice: row.is_available_practice,
    is_equipped_music_stand: row.is_equipped_music_stand,
    is_equipped_piano: row.is_equipped_piano,
    website_url: row.website_url,
    layout_image_url: row.layout_image_url,
    lottery_period: row.lottery_period,
    note: row.note,
    division_labels: parseJsonObject(row.division_labels),
    hall: toHall(row),
    reservation_system: row.b_reservation_system,
    updated_at: row.updated_at,
  };
}

function toInstitutionSummary(row: InstitutionRow): InstitutionSummary {
  return {
    id: row.id,
    building_id: row.building_id,
    municipality: row.b_municipality,
    building: row.b_name,
    institution: row.institution,
    institution_size: row.institution_size,
    is_available_strings: row.is_available_strings,
    is_available_woodwind: row.is_available_woodwind,
    is_available_brass: row.is_available_brass,
    is_available_percussion: row.is_available_percussion,
    is_available_practice: row.is_available_practice,
    is_equipped_music_stand: row.is_equipped_music_stand,
    is_equipped_piano: row.is_equipped_piano,
    updated_at: row.updated_at,
  };
}

function pushHeadcount(
  conditions: string[],
  args: unknown[],
  params: Pick<InstitutionsQueryParams, "minCapacity" | "minSeats">
): void {
  if (params.minCapacity !== undefined) {
    // UNKNOWN は残す。練習に貸すかを確かめられていない部屋を、練習会場の検索から消さない
    conditions.push(`i.capacity >= ?`, `i.is_available_practice <> ?`);
    args.push(params.minCapacity, UNAVAILABLE);
  }
  if (params.minSeats !== undefined) {
    conditions.push(`i.id IN (SELECT institution_id FROM halls WHERE seats >= ?)`);
    args.push(params.minSeats);
  }
}

function placeholders(n: number): string {
  return Array.from({ length: n }, () => "?").join(", ");
}

// 鍵が欠けた旧形式のカーソルは null にし、呼び出し側で先頭ページとして扱う
function cursorValues(cursor: string | undefined, keys: readonly string[]): string[] | null {
  if (!cursor) return null;
  const c = decodeCursor(cursor);
  if (!c) return null;
  const values = keys.map((k) => c[k]);
  return values.every((v) => v !== undefined) ? (values as string[]) : null;
}

function pushIn(
  conditions: string[],
  args: unknown[],
  column: string,
  values: string[] | undefined
): void {
  if (values && values.length > 0) {
    conditions.push(`${column} IN (${placeholders(values.length)})`);
    args.push(...values);
  }
}

async function fetchPage<Row, Item>(
  db: D1Database,
  sql: string,
  args: unknown[],
  limit: number,
  toItem: (row: Row) => Item,
  cursorOf: (last: Row) => Record<string, string>
): Promise<Page<Item>> {
  const { results } = await db
    .prepare(sql)
    .bind(...args, limit + 1)
    .all<Row>();
  const hasNextPage = results.length > limit;
  const rows = hasNextPage ? results.slice(0, limit) : results;
  const last = rows.at(-1);
  return {
    items: rows.map(toItem),
    pageInfo: {
      hasNextPage,
      endCursor: hasNextPage && last ? encodeCursor(cursorOf(last)) : null,
    },
  };
}

const INSTITUTION_COLUMNS = `
  i.*, b.prefecture AS b_prefecture, b.municipality AS b_municipality, b.name AS b_name,
  b.kana AS b_kana, b.system_name AS b_system_name, b.address AS b_address,
  b.reservation_system AS b_reservation_system,
  h.seats AS h_seats, h.stage_width AS h_stage_width, h.stage_depth AS h_stage_depth,
  h.is_equipped_acoustic_shell AS h_is_equipped_acoustic_shell, h.piano AS h_piano,
  h.dressing_rooms AS h_dressing_rooms, h.is_equipped_loading_dock AS h_is_equipped_loading_dock`;

// CROSS JOIN で建物を外側に固定する。統計が無いとプランナーが部屋を外側に選び、全件を並べ替えて LIMIT で止まらない
const INSTITUTION_LIST_FROM = `
  SELECT ${INSTITUTION_COLUMNS}
  FROM buildings b
  CROSS JOIN institutions i ON i.building_id = b.id
  LEFT JOIN halls h ON h.institution_id = i.id`;

const INSTITUTION_CURSOR_KEYS = [
  "municipality",
  "building_kana",
  "building_id",
  "institution_kana",
  "id",
] as const;

export async function listInstitutions(
  db: D1Database,
  params: InstitutionsQueryParams
): Promise<Page<InstitutionSummary | InstitutionDetail>> {
  const limit = clampLimit(params.limit);
  const conditions: string[] = [];
  const args: unknown[] = [];

  pushIn(conditions, args, "b.municipality", params.municipality);
  pushIn(conditions, args, "b.reservation_system", params.reservationSystem);
  if (params.buildingId) {
    conditions.push(`b.id = ?`);
    args.push(params.buildingId);
  }
  const availabilityFilters: [boolean | undefined, string][] = [
    [params.isAvailableStrings, "i.is_available_strings"],
    [params.isAvailableWoodwind, "i.is_available_woodwind"],
    [params.isAvailableBrass, "i.is_available_brass"],
    [params.isAvailablePercussion, "i.is_available_percussion"],
  ];
  for (const [flag, column] of availabilityFilters) {
    if (flag === true) {
      conditions.push(`${column} = ?`);
      args.push(AVAILABLE);
    }
  }
  pushIn(conditions, args, "i.institution_size", params.institutionSizes);
  pushHeadcount(conditions, args, params);
  const c = cursorValues(params.cursor, INSTITUTION_CURSOR_KEYS);
  if (c) {
    conditions.push(`(b.municipality, b.kana, b.id, i.institution_kana, i.id) > (?, ?, ?, ?, ?)`);
    args.push(...c);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const sql = `
    ${INSTITUTION_LIST_FROM}
    ${where}
    ORDER BY b.municipality, b.kana, b.id, i.institution_kana, i.id
    LIMIT ?`;
  return fetchPage(
    db,
    sql,
    args,
    limit,
    (row: InstitutionRow) => (params.detail ? toInstitutionDetail(row) : toInstitutionSummary(row)),
    (last) => ({
      municipality: last.b_municipality,
      building_kana: last.b_kana,
      building_id: last.building_id,
      institution_kana: last.institution_kana,
      id: last.id,
    })
  );
}

export async function getInstitutionDetail(
  db: D1Database,
  id: string
): Promise<InstitutionDetail | null> {
  const row = await db
    .prepare(
      `SELECT ${INSTITUTION_COLUMNS}
       FROM institutions i JOIN buildings b ON b.id = i.building_id
       LEFT JOIN halls h ON h.institution_id = i.id
       WHERE i.id = ?`
    )
    .bind(id)
    .first<InstitutionRow>();
  return row ? toInstitutionDetail(row) : null;
}

interface BuildingRow {
  id: string;
  prefecture: string;
  municipality: string;
  name: string;
  kana: string;
  system_name: string;
  address: string;
  reservation_system: string | null;
  updated_at: string;
}

function toBuildingDto(row: BuildingRow): BuildingDto {
  return {
    id: row.id,
    prefecture: row.prefecture,
    municipality: row.municipality,
    name: row.name,
    kana: row.kana,
    system_name: row.system_name,
    address: row.address,
    reservation_system: row.reservation_system,
    updated_at: row.updated_at,
  };
}

const BUILDING_CURSOR_KEYS = ["municipality", "kana", "id"] as const;

export async function listBuildings(
  db: D1Database,
  params: BuildingsQueryParams
): Promise<Page<BuildingDto>> {
  const limit = clampLimit(params.limit);
  const conditions: string[] = [];
  const args: unknown[] = [];
  pushIn(conditions, args, "municipality", params.municipality);
  pushIn(conditions, args, "reservation_system", params.reservationSystem);
  const c = cursorValues(params.cursor, BUILDING_CURSOR_KEYS);
  if (c) {
    conditions.push(`(municipality, kana, id) > (?, ?, ?)`);
    args.push(...c);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const sql = `
    SELECT * FROM buildings
    ${where}
    ORDER BY municipality, kana, id
    LIMIT ?`;
  return fetchPage(db, sql, args, limit, toBuildingDto, (last) => ({
    municipality: last.municipality,
    kana: last.kana,
    id: last.id,
  }));
}

export async function getBuildingDetail(
  db: D1Database,
  id: string
): Promise<BuildingDetail | null> {
  const [building, institutions] = await db.batch([
    db.prepare(`SELECT * FROM buildings WHERE id = ?`).bind(id),
    db
      .prepare(`${INSTITUTION_LIST_FROM} WHERE b.id = ? ORDER BY i.institution_kana, i.id`)
      .bind(id),
  ]);
  const row = (building?.results as BuildingRow[] | undefined)?.[0];
  if (!row) return null;
  return {
    ...toBuildingDto(row),
    institutions: ((institutions?.results ?? []) as InstitutionRow[]).map(toInstitutionSummary),
  };
}

interface ReservationRow {
  institution_id: string;
  date: string;
  reservation: string;
  is_holiday: number;
  morning_vacated_at: string | null;
  afternoon_vacated_at: string | null;
  evening_vacated_at: string | null;
  slot_vacated_at: string | null;
  updated_at: string;
  i_reservation_system: string | null;
}

const isNewlyVacant = (vacant: boolean, vacatedAt: string | null, since: string) =>
  vacant && vacatedAt !== null && vacatedAt >= since;

function newlyVacantDivisions(
  row: ReservationRow,
  reservation: Record<string, string>,
  system: ReservationSystemConfig | undefined,
  since: string
): string[] {
  const slots = row.slot_vacated_at === null ? null : parseJsonObject(row.slot_vacated_at);
  const divisions = NOTIFICATION_DIVISIONS.flatMap((band) =>
    getBandDivisions(system, band).filter((division) =>
      isNewlyVacant(
        reservation[division] === VACANT,
        slots ? (slots[division] ?? null) : row[`${band}_vacated_at`],
        since
      )
    )
  );
  return [...new Set(divisions)];
}

function toReservationDto(row: ReservationRow, since: string): ReservationDto {
  const reservation = parseReservation(row.reservation);
  const system = getReservationSystem(row.i_reservation_system ?? "");
  const isVacant = (band: NotificationDivision) =>
    getBandDivisions(system, band).some((division) => reservation[division] === VACANT);
  const [morning, afternoon, evening] = [
    isVacant("morning"),
    isVacant("afternoon"),
    isVacant("evening"),
  ];
  return {
    institution_id: row.institution_id,
    date: row.date,
    reservation,
    is_holiday: toBool(row.is_holiday),
    is_morning_vacant: morning,
    is_afternoon_vacant: afternoon,
    is_evening_vacant: evening,
    is_morning_newly_vacant: isNewlyVacant(morning, row.morning_vacated_at, since),
    is_afternoon_newly_vacant: isNewlyVacant(afternoon, row.afternoon_vacated_at, since),
    is_evening_newly_vacant: isNewlyVacant(evening, row.evening_vacated_at, since),
    newly_vacant_divisions: newlyVacantDivisions(row, reservation, system, since),
    updated_at: row.updated_at,
  };
}

function parseReservation(value: string): Record<string, string> {
  try {
    const parsed = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export async function loadHolidays(db: D1Database): Promise<string[]> {
  const { results } = await db.prepare(`SELECT date FROM holidays`).all<{ date: string }>();
  return results.map((r) => r.date);
}

export async function listHolidays(
  db: D1Database,
  startDate: string,
  endDate: string
): Promise<Holiday[]> {
  const { results } = await db
    .prepare(`SELECT date, name FROM holidays WHERE date BETWEEN ? AND ? ORDER BY date`)
    .bind(startDate, endDate)
    .all<Holiday>();
  return results.map((r) => ({ date: r.date, name: r.name }));
}

const IS_HOLIDAY_EXPR = (dateCol: string) =>
  `(strftime('%w', ${dateCol}) IN ('0', '6') OR ${dateCol} IN (SELECT value FROM json_each(?)))`;

export async function listInstitutionReservations(
  db: D1Database,
  id: string,
  params: {
    startDate?: string | undefined;
    endDate?: string | undefined;
    limit?: number | undefined;
    cursor?: string | undefined;
  },
  holidays: string[]
): Promise<Page<ReservationDto>> {
  const limit = clampLimit(params.limit);
  const since = newlyVacantSince();
  const conditions: string[] = [`institution_id = ?`];
  const args: unknown[] = [id, JSON.stringify(holidays), id];
  if (params.startDate) {
    conditions.push(`date >= ?`);
    args.push(params.startDate);
  }
  if (params.endDate) {
    conditions.push(`date <= ?`);
    args.push(params.endDate);
  }
  if (params.cursor) {
    const c = decodeCursor(params.cursor);
    if (c) {
      conditions.push(`date > ?`);
      args.push(c["date"]);
    }
  }
  const sql = `
    SELECT institution_id, date, reservation, updated_at,
           (SELECT b.reservation_system FROM institutions i JOIN buildings b ON b.id = i.building_id
            WHERE i.id = ?) AS i_reservation_system,
           morning_vacated_at, afternoon_vacated_at, evening_vacated_at, slot_vacated_at,
           ${IS_HOLIDAY_EXPR("date")} AS is_holiday
    FROM reservations
    WHERE ${conditions.join(" AND ")}
    ORDER BY date
    LIMIT ?`;
  return fetchPage(
    db,
    sql,
    args,
    limit,
    (row: ReservationRow) => toReservationDto(row, since),
    (last) => ({ date: last.date })
  );
}

interface SearchRow extends ReservationRow {
  i_id: string;
  i_building_id: string;
  i_municipality: string;
  i_building: string;
  i_institution: string;
  i_institution_size: string;
  i_division_labels: string;
}

// 生成列の has_*_vacancy は同じ行しか見られず、予約システムごとに時刻が違う DIVISION_n を含められない。
const HAS_VACANCY = (band: NotificationDivision) => {
  const cases = Object.values<ReservationSystemConfig>(RESERVATION_SYSTEMS).flatMap((system) => {
    const divisions = system.divisionBands?.[band] ?? [];
    if (divisions.length === 0) return [];
    const statuses = divisions.map((division) => `r.reservation ->> '$.${division}'`);
    return [`WHEN '${system.key}' THEN COALESCE('${VACANT}' IN (${statuses.join(", ")}), 0)`];
  });
  return `(r.has_${band}_vacancy = 1 OR CASE b.reservation_system ${cases.join(" ")} ELSE 0 END)`;
};

export async function searchReservations(
  db: D1Database,
  params: ReservationSearchQueryParams,
  holidays: string[]
): Promise<Page<ReservationSearchHit>> {
  const limit = clampLimit(params.limit);
  const since = newlyVacantSince();
  const conditions: string[] = [`r.date >= ?`, `r.date <= ?`];
  // 先頭は SELECT 式の IS_HOLIDAY_EXPR が使う祝日配列
  const args: unknown[] = [JSON.stringify(holidays), params.startDate, params.endDate];

  pushIn(conditions, args, "b.municipality", params.municipality);
  pushIn(conditions, args, "b.reservation_system", params.reservationSystem);
  if (params.buildingId) {
    conditions.push(`i.building_id = ?`);
    args.push(params.buildingId);
  }
  if (params.isHoliday === true) {
    conditions.push(IS_HOLIDAY_EXPR("r.date"));
    args.push(JSON.stringify(holidays));
  }
  const vacancyFilters: [boolean | undefined, string][] = [
    [params.isMorningVacant, HAS_VACANCY("morning")],
    [params.isAfternoonVacant, HAS_VACANCY("afternoon")],
    [params.isEveningVacant, HAS_VACANCY("evening")],
  ];
  for (const [flag, condition] of vacancyFilters) {
    if (flag === true) {
      conditions.push(condition);
    }
  }
  const availabilityFilters: [boolean | undefined, string][] = [
    [params.isAvailableStrings, "i.is_available_strings"],
    [params.isAvailableWoodwind, "i.is_available_woodwind"],
    [params.isAvailableBrass, "i.is_available_brass"],
    [params.isAvailablePercussion, "i.is_available_percussion"],
  ];
  for (const [flag, column] of availabilityFilters) {
    if (flag === true) {
      conditions.push(`${column} = ?`);
      args.push(AVAILABLE);
    }
  }
  pushIn(conditions, args, "i.institution_size", params.institutionSizes);
  pushHeadcount(conditions, args, params);
  if (params.cursor) {
    const c = decodeCursor(params.cursor);
    if (c) {
      conditions.push(`(r.date, r.institution_id) > (?, ?)`);
      args.push(c["date"], c["institution_id"]);
    }
  }

  const sql = `
    ${SEARCH_SELECT}
    WHERE ${conditions.join(" AND ")}
    ORDER BY r.date, r.institution_id
    LIMIT ?`;
  return fetchPage(
    db,
    sql,
    args,
    limit,
    (row: SearchRow) => toSearchHit(row, since),
    (last) => ({ date: last.date, institution_id: last.institution_id })
  );
}

// 先頭の ? は IS_HOLIDAY_EXPR が使う祝日配列
const SEARCH_SELECT = `
    SELECT r.institution_id, r.date, r.reservation, r.updated_at,
           r.morning_vacated_at, r.afternoon_vacated_at, r.evening_vacated_at, r.slot_vacated_at,
           ${IS_HOLIDAY_EXPR("r.date")} AS is_holiday,
           i.id AS i_id, i.building_id AS i_building_id, b.municipality AS i_municipality,
           b.name AS i_building, i.institution AS i_institution,
           i.institution_size AS i_institution_size, i.division_labels AS i_division_labels,
           b.reservation_system AS i_reservation_system
    FROM reservations r
    JOIN institutions i ON i.id = r.institution_id
    JOIN buildings b ON b.id = i.building_id`;

function toSearchHit(row: SearchRow, since: string): ReservationSearchHit {
  return {
    reservation: toReservationDto(row, since),
    institution: {
      id: row.i_id,
      building_id: row.i_building_id,
      municipality: row.i_municipality,
      building: row.i_building,
      institution: row.i_institution,
      institution_size: row.i_institution_size,
      division_labels: parseJsonObject(row.i_division_labels),
      reservation_system: row.i_reservation_system,
    },
  };
}

const MAX_NEW_VACANCIES = 100;

// 予約の差分から出す。施設で先に絞るのは、日付インデックスから入ると全自治体の未来の行を読むため。
export async function listNewVacancies(
  db: D1Database,
  rules: NotificationRule[],
  today: string,
  holidays: string[]
): Promise<ReservationSearchHit[]> {
  if (rules.length === 0) return [];
  const since = newlyVacantSince();
  const statements = rules.map((rule) => {
    const divisions = rule.divisions.length > 0 ? rule.divisions : NOTIFICATION_DIVISIONS;
    const conditions = [
      `r.institution_id IN (
         SELECT i2.id FROM institutions i2 JOIN buildings b2 ON b2.id = i2.building_id
         WHERE b2.municipality = ?${rule.institution_id ? " AND i2.id = ?" : ""})`,
      `r.date >= ?`,
      `(${divisions.map((d) => `(r.${d}_vacated_at >= ? AND ${HAS_VACANCY(d)})`).join(" OR ")})`,
    ];
    const args: unknown[] = [JSON.stringify(holidays), rule.municipality];
    if (rule.institution_id) args.push(rule.institution_id);
    args.push(today, ...divisions.map(() => since));
    if (rule.weekdays.length > 0) {
      conditions.push(
        `CAST(strftime('%w', r.date) AS INTEGER) IN (${placeholders(rule.weekdays.length)})`
      );
      args.push(...rule.weekdays);
    }
    return db
      .prepare(
        `${SEARCH_SELECT} WHERE ${conditions.join(" AND ")} ORDER BY r.date, r.institution_id LIMIT ?`
      )
      .bind(...args, MAX_NEW_VACANCIES);
  });
  const results = await db.batch<SearchRow>(statements);
  const hits = new Map<string, ReservationSearchHit>();
  rules.forEach(({ divisions }, index) => {
    const wants = (band: NotificationDivision) =>
      divisions.length === 0 || divisions.includes(band);
    for (const row of results[index]?.results ?? []) {
      const key = `${row.institution_id}/${row.date}`;
      const hit = toSearchHit(row, since);
      const r = hit.reservation;
      const found = hits.get(key)?.reservation;
      r.is_morning_newly_vacant =
        found?.is_morning_newly_vacant || (wants("morning") && r.is_morning_newly_vacant);
      r.is_afternoon_newly_vacant =
        found?.is_afternoon_newly_vacant || (wants("afternoon") && r.is_afternoon_newly_vacant);
      r.is_evening_newly_vacant =
        found?.is_evening_newly_vacant || (wants("evening") && r.is_evening_newly_vacant);
      hits.set(key, hit);
    }
  });
  return [...hits.values()]
    .sort(
      (a, b) =>
        a.reservation.date.localeCompare(b.reservation.date) ||
        a.institution.id.localeCompare(b.institution.id)
    )
    .slice(0, MAX_NEW_VACANCIES);
}

/**
 * ORDER BY は searchReservations と同じ (date, institution_id) にせず PK 順に揃える。
 * `WITHOUT ROWID` の物理順と食い違うと SQLite がページごとに全件を一時 B-tree でソートし、
 * コストが O(N^2 / page) に膨らむ（全自治体 1 巡で約 500 万行読み）。
 * municipality で絞らないのも同じ理由（institutions と JOIN すると全件ソートが復活する）。
 */
export async function exportReservations(
  db: D1Database,
  params: { limit?: number | undefined; cursor?: string | undefined }
): Promise<Page<ReservationExportRow>> {
  const requested = params.limit && params.limit > 0 ? params.limit : MAX_EXPORT_LIMIT;
  const limit = Math.min(requested, MAX_EXPORT_LIMIT);
  const args: unknown[] = [];
  let where = "";
  if (params.cursor) {
    const c = decodeCursor(params.cursor);
    if (c) {
      where = `WHERE (institution_id, date) > (?, ?)`;
      args.push(c["institution_id"], c["date"]);
    }
  }
  const sql = `
    SELECT institution_id, date, reservation
    FROM reservations
    ${where}
    ORDER BY institution_id, date
    LIMIT ?`;
  return fetchPage(
    db,
    sql,
    args,
    limit,
    (row: { institution_id: string; date: string; reservation: string }) => ({
      institution_id: row.institution_id,
      date: row.date,
      reservation: parseReservation(row.reservation),
    }),
    (last) => ({ institution_id: last.institution_id, date: last.date })
  );
}

export async function listScrapeRuns(db: D1Database): Promise<ScrapeRun[]> {
  const { results } = await db
    .prepare(
      `SELECT reservation_system, MAX(fetched_at) AS fetched_at FROM scrape_runs GROUP BY reservation_system`
    )
    .all<{ reservation_system: string; fetched_at: string }>();
  return results.flatMap((r) => {
    const system = getReservationSystem(r.reservation_system);
    return system
      ? [
          {
            reservation_system: r.reservation_system,
            municipality: system.municipality,
            fetched_at: r.fetched_at,
          },
        ]
      : [];
  });
}
