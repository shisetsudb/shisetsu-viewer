import {
  canonicalizeReservation,
  getBandDivisions,
  NOTIFICATION_DIVISIONS,
  type Building,
  type Institution,
  type ReservationLabels,
} from "@shisetsu-viewer/shared";

export interface UpsertResult {
  rowsWritten: number;
}

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;

const VACANT = "RESERVATION_STATUS_VACANT";
const OLD = "reservations.reservation";

// 前の行に無いコマをすべて「空いた」とは扱わない。午後 → 午後1/2 の切り替えで、既存の空きに一斉に新着が付く。
// 時間帯に空きがあったなら時間帯の時刻を引き継ぐ。slot_vacated_at がまだ無い行のコマも同じ。
const VACATED_AT = (labels: ReservationLabels | undefined) => {
  const bands = NOTIFICATION_DIVISIONS.map((band) => {
    const divisions = getBandDivisions(labels, band);
    return {
      inBand: `slot IN (${divisions.map((d) => `'${d}'`).join(", ")})`,
      wasVacant: `'${VACANT}' IN (${divisions.map((d) => `${OLD} ->> '$.${d}'`).join(", ")})`,
      vacatedAt: `reservations.${band}_vacated_at`,
    };
  });
  const slots = [
    ...new Set(NOTIFICATION_DIVISIONS.flatMap((band) => getBandDivisions(labels, band))),
  ];
  // コマの一覧を json_each(excluded.reservation) で得ると、コマの数だけ rows read が増える。
  return `SELECT json_group_object(slot, at) FILTER (WHERE at IS NOT NULL),
           ${bands.map(({ inBand }) => `MAX(at) FILTER (WHERE ${inBand})`).join(",\n           ")}
         FROM (
           SELECT slot, CASE
             WHEN ${OLD} ->> slot <> '${VACANT}' THEN ${NOW}
             WHEN ${OLD} ->> slot = '${VACANT}' AND reservations.slot_vacated_at IS NOT NULL
               THEN reservations.slot_vacated_at ->> slot
             ${bands
               .map((b) => `WHEN ${b.inBand} THEN IIF(${b.wasVacant}, ${b.vacatedAt}, ${NOW})`)
               .join("\n             ")}
           END AS at
           FROM (SELECT column1 AS slot FROM (VALUES ${slots.map((d) => `('${d}')`).join(", ")}))
           WHERE excluded.reservation ->> slot = '${VACANT}'
         )`;
};

function rowsWritten(result: D1Response): number {
  return result.meta.rows_written ?? result.meta.changes ?? 0;
}

// reservation を canonicalize するのは、キー順の揺れで無変更行を UPDATE して D1 の書き込み枠を浪費しないため
export async function upsertReservations(
  db: D1Database,
  rows: { institution_id: string; date: string; reservation: Record<string, string> }[],
  labels?: ReservationLabels
): Promise<UpsertResult> {
  if (rows.length === 0) return { rowsWritten: 0 };
  const payload = JSON.stringify(
    rows.map((r) => ({
      institution_id: r.institution_id,
      date: r.date,
      reservation: canonicalizeReservation(r.reservation),
    }))
  );
  const result = await db
    .prepare(
      `INSERT INTO reservations (institution_id, date, reservation)
       SELECT je.value ->> '$.institution_id', je.value ->> '$.date', je.value ->> '$.reservation'
       FROM json_each(?1) AS je
       WHERE TRUE
       ON CONFLICT (institution_id, date) DO UPDATE SET
         reservation = excluded.reservation,
         updated_at  = ${NOW},
         (slot_vacated_at, morning_vacated_at, afternoon_vacated_at, evening_vacated_at) =
           (${VACATED_AT(labels)})
       WHERE reservations.reservation IS NOT excluded.reservation`
    )
    .bind(payload)
    .run();
  return { rowsWritten: rowsWritten(result) };
}

const BUILDING_COLUMNS = [
  "prefecture",
  "municipality",
  "name",
  "kana",
  "system_name",
  "address",
  "reservation_system",
] as const;

const INSTITUTION_COLUMNS = [
  "building_id",
  "institution",
  "institution_kana",
  "institution_system_name",
  "capacity",
  "area",
  "institution_size",
  "fee_divisions",
  "weekday_usage_fee",
  "holiday_usage_fee",
  "is_available_strings",
  "is_available_woodwind",
  "is_available_brass",
  "is_available_percussion",
  "is_available_practice",
  "is_equipped_music_stand",
  "is_equipped_piano",
  "website_url",
  "layout_image_url",
  "lottery_period",
  "note",
  "division_labels",
] as const;

const HALL_COLUMNS = [
  "seats",
  "stage_width",
  "stage_depth",
  "is_equipped_acoustic_shell",
  "piano",
  "dressing_rooms",
  "is_equipped_loading_dock",
] as const;

const JSON_COLUMN_DEFAULTS: Readonly<Record<string, unknown>> = {
  fee_divisions: [],
  weekday_usage_fee: [],
  holiday_usage_fee: [],
  division_labels: {},
};

function upsertSql(table: string, columns: readonly string[], key = "id"): string {
  const insertCols = [key, ...columns];
  const selectExprs = insertCols.map((c) => `je.value ->> '$.${c}'`);
  const setClause = columns.map((c) => `${c} = excluded.${c}`).join(",\n         ");
  const changeGuard = columns
    .map((c) => `${table}.${c} IS NOT excluded.${c}`)
    .join("\n          OR ");
  return `INSERT INTO ${table} (${insertCols.join(", ")})
       SELECT ${selectExprs.join(", ")}
       FROM json_each(?1) AS je
       WHERE TRUE
       ON CONFLICT (${key}) DO UPDATE SET
         ${setClause},
         updated_at = ${NOW}
       WHERE ${changeGuard}`;
}

const BUILDING_UPSERT_SQL = upsertSql("buildings", BUILDING_COLUMNS);
const INSTITUTION_UPSERT_SQL = upsertSql("institutions", INSTITUTION_COLUMNS);
const HALL_UPSERT_SQL = upsertSql("halls", HALL_COLUMNS, "institution_id");
const HALL_DELETE_SQL = `DELETE FROM halls
       WHERE institution_id IN (SELECT je.value FROM json_each(?1) AS je)`;

export async function upsertBuildings(db: D1Database, rows: Building[]): Promise<UpsertResult> {
  if (rows.length === 0) return { rowsWritten: 0 };
  const payload = JSON.stringify(
    rows.map((row) => {
      const record: Record<string, unknown> = { id: row.id };
      for (const c of BUILDING_COLUMNS) record[c] = row[c] ?? null;
      return record;
    })
  );
  const result = await db.prepare(BUILDING_UPSERT_SQL).bind(payload).run();
  return { rowsWritten: rowsWritten(result) };
}

export async function upsertInstitutions(
  db: D1Database,
  rows: Institution[]
): Promise<UpsertResult> {
  if (rows.length === 0) return { rowsWritten: 0 };
  const payload = JSON.stringify(
    rows.map((row) => {
      const record: Record<string, unknown> = { id: row.id };
      for (const c of INSTITUTION_COLUMNS) {
        const value = row[c];
        record[c] =
          c in JSON_COLUMN_DEFAULTS
            ? JSON.stringify(value ?? JSON_COLUMN_DEFAULTS[c])
            : (value ?? null);
      }
      return record;
    })
  );
  const halls = rows.flatMap((row) => {
    if (!row.hall) return [];
    const record: Record<string, unknown> = { institution_id: row.id };
    for (const c of HALL_COLUMNS) record[c] = row.hall[c] ?? null;
    return [record];
  });
  const notHalls = rows.filter((row) => !row.hall).map((row) => row.id);
  // halls は institutions を外部キーで指すので、部屋を先に書く
  const results = await db.batch([
    db.prepare(INSTITUTION_UPSERT_SQL).bind(payload),
    db.prepare(HALL_UPSERT_SQL).bind(JSON.stringify(halls)),
    db.prepare(HALL_DELETE_SQL).bind(JSON.stringify(notHalls)),
  ]);
  return { rowsWritten: results.reduce((sum, result) => sum + rowsWritten(result), 0) };
}

export async function upsertHolidays(
  db: D1Database,
  rows: { date: string; name: string }[]
): Promise<UpsertResult> {
  if (rows.length === 0) return { rowsWritten: 0 };
  const payload = JSON.stringify(rows);
  const result = await db
    .prepare(
      `INSERT INTO holidays (date, name)
       SELECT je.value ->> '$.date', je.value ->> '$.name'
       FROM json_each(?1) AS je
       WHERE TRUE
       ON CONFLICT (date) DO UPDATE SET name = excluded.name
       WHERE holidays.name IS NOT excluded.name`
    )
    .bind(payload)
    .run();
  return { rowsWritten: rowsWritten(result) };
}

export async function recordScrapeRun(
  db: D1Database,
  reservationSystem: string,
  runId: string,
  written: number
): Promise<void> {
  await db.batch([
    db
      .prepare(
        `INSERT INTO scrape_runs (reservation_system, run_id, run_date, fetched_at, rows_written)
       VALUES (?1, ?2, date('now'), ${NOW}, ?3)
       ON CONFLICT (reservation_system, run_id) DO UPDATE SET
         rows_written = scrape_runs.rows_written + excluded.rows_written,
         fetched_at   = excluded.fetched_at`
      )
      .bind(reservationSystem, runId, written),
    // 剪定しないと todayRowsWritten と /v1/scrape-runs の全表スキャンが線形に太る
    db.prepare(`DELETE FROM scrape_runs WHERE run_date < date('now', '-35 days')`),
  ]);
}

/** 当日は UTC で区切る */
export async function todayRowsWritten(db: D1Database): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COALESCE(SUM(rows_written), 0) AS total FROM scrape_runs WHERE run_date = date('now')`
    )
    .first<{ total: number }>();
  return row?.total ?? 0;
}
