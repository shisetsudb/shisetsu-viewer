import {
  getReservationSystem,
  type Building,
  type Hall,
  type Institution,
} from "@shisetsu-viewer/shared";
import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";

import {
  getInstitutionDetail,
  listInstitutionReservations,
  searchReservations,
} from "../src/db/queries.ts";
import {
  recordScrapeRun,
  todayRowsWritten,
  upsertBuildings,
  upsertHolidays,
  upsertInstitutions,
  upsertReservations,
} from "../src/db/upsert.ts";

const INST_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

beforeEach(async () => {
  await env.DB.exec("DELETE FROM reservations");
  await env.DB.exec("DELETE FROM halls");
  await env.DB.exec("DELETE FROM institutions");
  await env.DB.exec("DELETE FROM buildings");
  await env.DB.exec("DELETE FROM holidays");
  await env.DB.exec("DELETE FROM daily_writes");
});

function reservationRows(count: number, morning = "RESERVATION_STATUS_STATUS_1") {
  return Array.from({ length: count }, (_, i) => ({
    institution_id: INST_ID,
    date: `2026-08-${String(i + 1).padStart(2, "0")}`,
    reservation: {
      RESERVATION_DIVISION_MORNING: morning,
      RESERVATION_DIVISION_AFTERNOON: "RESERVATION_STATUS_STATUS_1",
    },
  }));
}

describe("upsertReservations（差分 upsert）", () => {
  it("新規 30 行を insert し、生成列が計算される", async () => {
    const res = await upsertReservations(env.DB, reservationRows(30, "RESERVATION_STATUS_VACANT"));
    expect(res.rowsWritten).toBeGreaterThanOrEqual(30);
    const row = await env.DB.prepare(
      `SELECT is_morning_vacant AS m FROM reservations WHERE institution_id = ? AND date = ?`
    )
      .bind(INST_ID, "2026-08-01")
      .first<{ m: number }>();
    expect(row?.m).toBe(1);
  });

  it("同一データの再 upsert は rows_written = 0（差分ガードの核心）", async () => {
    const rows = reservationRows(30);
    await upsertReservations(env.DB, rows);
    const second = await upsertReservations(env.DB, rows);
    expect(second.rowsWritten).toBe(0);
  });

  it("1 行だけ変えると 1 行のみ更新、その行の updated_at だけ進む", async () => {
    const rows = reservationRows(30);
    await upsertReservations(env.DB, rows);
    const before = await env.DB.prepare(
      `SELECT date, updated_at FROM reservations ORDER BY date`
    ).all<{ date: string; updated_at: string }>();

    const changed = rows.map((r, i) =>
      i === 5
        ? {
            ...r,
            reservation: {
              ...r.reservation,
              RESERVATION_DIVISION_MORNING: "RESERVATION_STATUS_STATUS_2",
            },
          }
        : r
    );
    // updated_at に strftime の %f でミリ秒差を出す
    await new Promise((resolve) => setTimeout(resolve, 5));
    const res = await upsertReservations(env.DB, changed);
    expect(res.rowsWritten).toBe(1);

    const after = await env.DB.prepare(
      `SELECT date, updated_at FROM reservations ORDER BY date`
    ).all<{ date: string; updated_at: string }>();
    const updatedAt = ({ results }: typeof after) =>
      results.find((r) => r.date === "2026-08-06")!.updated_at;
    expect(updatedAt(after) > updatedAt(before)).toBe(true);
    const unchangedBefore = before.results.find((r) => r.date === "2026-08-01")!;
    const unchangedAfter = after.results.find((r) => r.date === "2026-08-01")!;
    expect(unchangedAfter.updated_at).toBe(unchangedBefore.updated_at);
  });

  it("キー順だけ違う再 upsert は無変更（canonicalize の効果）", async () => {
    await upsertReservations(env.DB, [
      {
        institution_id: INST_ID,
        date: "2026-08-01",
        reservation: {
          RESERVATION_DIVISION_MORNING: "RESERVATION_STATUS_STATUS_1",
          RESERVATION_DIVISION_AFTERNOON: "RESERVATION_STATUS_STATUS_1",
        },
      },
    ]);
    const second = await upsertReservations(env.DB, [
      {
        institution_id: INST_ID,
        date: "2026-08-01",
        reservation: {
          RESERVATION_DIVISION_AFTERNOON: "RESERVATION_STATUS_STATUS_1",
          RESERVATION_DIVISION_MORNING: "RESERVATION_STATUS_STATUS_1",
        },
      },
    ]);
    expect(second.rowsWritten).toBe(0);
  });
});

const VACANT = "RESERVATION_STATUS_VACANT";
const FILLED = "RESERVATION_STATUS_STATUS_1";
const vacancyRow = (morning: string, evening = FILLED) => ({
  institution_id: INST_ID,
  date: "2026-08-01",
  reservation: { RESERVATION_DIVISION_MORNING: morning, RESERVATION_DIVISION_EVENING: evening },
});
const readVacatedAt = () =>
  env.DB.prepare(
    `SELECT morning_vacated_at AS m, afternoon_vacated_at AS a, evening_vacated_at AS e
     FROM reservations WHERE institution_id = ?`
  )
    .bind(INST_ID)
    .first<{ m: string | null; a: string | null; e: string | null }>();

const singleAfternoonRow = (status: string) => ({
  institution_id: INST_ID,
  date: "2026-08-01",
  reservation: { RESERVATION_DIVISION_AFTERNOON: status },
});
const afternoonRow = (one: string, two: string) => ({
  institution_id: INST_ID,
  date: "2026-08-01",
  reservation: {
    RESERVATION_DIVISION_AFTERNOON_ONE: one,
    RESERVATION_DIVISION_AFTERNOON_TWO: two,
  },
});

const hourly = (status: string) => ({
  institution_id: INST_ID,
  date: "2026-08-01",
  reservation: { RESERVATION_DIVISION_DIVISION_4: status },
});

describe("upsertReservations の *_vacated_at", () => {
  it("初めて取得した空き枠には付けない", async () => {
    await upsertReservations(env.DB, [vacancyRow(VACANT, VACANT)]);
    expect(await readVacatedAt()).toEqual({ m: null, a: null, e: null });
  });

  it("空きに変わった区分にだけ付ける", async () => {
    await upsertReservations(env.DB, [vacancyRow(FILLED)]);
    await upsertReservations(env.DB, [vacancyRow(VACANT)]);
    const got = await readVacatedAt();
    expect(got?.m).not.toBeNull();
    expect(got?.e).toBeNull();
  });

  it("空きが無くなった時間帯の時刻は消し、別の時間帯の時刻は保つ", async () => {
    await upsertReservations(env.DB, [vacancyRow(FILLED)]);
    await upsertReservations(env.DB, [vacancyRow(VACANT, VACANT)]);
    const first = await readVacatedAt();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await upsertReservations(env.DB, [vacancyRow(FILLED, VACANT)]);
    expect(await readVacatedAt()).toEqual({ m: null, a: null, e: first?.e });
    expect(first?.e).not.toBeNull();
  });

  it("空きのまま他の区分だけ変わっても付け直さない", async () => {
    await upsertReservations(env.DB, [vacancyRow(FILLED)]);
    await upsertReservations(env.DB, [vacancyRow(VACANT)]);
    const first = await readVacatedAt();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await upsertReservations(env.DB, [vacancyRow(VACANT, "RESERVATION_STATUS_STATUS_2")]);
    expect(await readVacatedAt()).toEqual(first);
  });

  it("空きに変わった行の書き込みは索引を含めて 2 行で、予算モデルの 1 行あたりの上限を超えない", async () => {
    await upsertReservations(env.DB, [vacancyRow(FILLED)]);
    expect((await upsertReservations(env.DB, [vacancyRow(VACANT)])).rowsWritten).toBe(2);
    await upsertReservations(env.DB, [vacancyRow(FILLED)]);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect((await upsertReservations(env.DB, [vacancyRow(VACANT)])).rowsWritten).toBe(2);
  });

  it("分割枠は片方が空きに変わった時点で付ける", async () => {
    await upsertReservations(env.DB, [afternoonRow(FILLED, FILLED)]);
    await upsertReservations(env.DB, [afternoonRow(VACANT, FILLED)]);
    expect((await readVacatedAt())?.a).not.toBeNull();
  });

  it("分割枠の片方が空いたまま、もう片方が空いたときにも付ける", async () => {
    await upsertReservations(env.DB, [afternoonRow(VACANT, FILLED)]);
    await upsertReservations(env.DB, [afternoonRow(VACANT, VACANT)]);
    expect((await readVacatedAt())?.a).not.toBeNull();
  });

  it("午後から午後1・午後2 への切り替えでは、空いたままの枠に付けない", async () => {
    await upsertReservations(env.DB, [singleAfternoonRow(VACANT)]);
    await upsertReservations(env.DB, [afternoonRow(VACANT, FILLED)]);
    expect((await readVacatedAt())?.a).toBeNull();
  });

  it("午後1・午後2 から午後への巻き戻しでは、空いたままの枠に付けない", async () => {
    await upsertReservations(env.DB, [afternoonRow(VACANT, FILLED)]);
    await upsertReservations(env.DB, [singleAfternoonRow(VACANT)]);
    expect((await readVacatedAt())?.a).toBeNull();
  });

  it("コマの構成が変わり、埋まっていた午後が空いたときは付ける", async () => {
    await upsertReservations(env.DB, [singleAfternoonRow(FILLED)]);
    await upsertReservations(env.DB, [afternoonRow(FILLED, VACANT)]);
    expect((await readVacatedAt())?.a).not.toBeNull();
  });

  it("分割枠で空いているコマが入れ替わったときにも付ける", async () => {
    await upsertReservations(env.DB, [afternoonRow(VACANT, FILLED)]);
    await upsertReservations(env.DB, [afternoonRow(FILLED, VACANT)]);
    expect((await readVacatedAt())?.a).not.toBeNull();
  });

  it.each([
    ["tokyo-adachi", "a"],
    ["tokyo-katsushika", "m"],
  ])("1 時間ごとのコマは予約システムの時刻で時間帯を決める（%s）", async (key, band) => {
    const system = getReservationSystem(key);
    await upsertReservations(env.DB, [hourly(FILLED)], system);
    await upsertReservations(env.DB, [hourly(VACANT)], system);
    const got = await readVacatedAt();
    expect(Object.entries(got ?? {}).flatMap(([k, at]) => (at ? [k] : []))).toEqual([band]);
  });
});

const BUILDING_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const building: Building = {
  id: BUILDING_ID,
  prefecture: "PREFECTURE_TOKYO",
  municipality: "MUNICIPALITY_KITA",
  name: "赤羽会館",
  kana: "アカバネカイカン",
  system_name: "赤羽会館",
  address: "北区赤羽南1丁目13−1",
  reservation_system: "tokyo-kita",
};

const base: Institution = {
  id: INST_ID,
  building_id: BUILDING_ID,
  institution: "室",
  institution_kana: "しつ",
  institution_system_name: "isys",
  capacity: 100,
  area: 50.5,
  institution_size: "INSTITUTION_SIZE_LARGE",
  fee_divisions: ["FEE_DIVISION_MORNING"],
  weekday_usage_fee: [{ division: "FEE_DIVISION_MORNING", fee: 1000 }],
  holiday_usage_fee: [],
  is_available_strings: "AVAILABILITY_DIVISION_AVAILABLE",
  is_available_woodwind: "AVAILABILITY_DIVISION_UNKNOWN",
  is_available_brass: "AVAILABILITY_DIVISION_UNKNOWN",
  is_available_percussion: "AVAILABILITY_DIVISION_UNKNOWN",
  is_available_practice: "AVAILABILITY_DIVISION_AVAILABLE",
  is_equipped_music_stand: "EQUIPMENT_DIVISION_UNKNOWN",
  is_equipped_piano: "EQUIPMENT_DIVISION_UNKNOWN",
  website_url: "",
  layout_image_url: "",
  lottery_period: "",
  note: "",
};

const hall: Hall = {
  seats: 646,
  stage_width: 14.5,
  stage_depth: null,
  is_equipped_acoustic_shell: "EQUIPMENT_DIVISION_EQUIPPED",
  piano: "スタインウェイ D-274",
  dressing_rooms: null,
  is_equipped_loading_dock: "EQUIPMENT_DIVISION_UNKNOWN",
};

describe("upsertInstitutions", () => {
  beforeEach(async () => {
    await upsertBuildings(env.DB, [building]);
  });

  it("新規 insert 後、同一データ再送は rows_written = 0", async () => {
    const first = await upsertInstitutions(env.DB, [base]);
    expect(first.rowsWritten).toBeGreaterThanOrEqual(1);
    const second = await upsertInstitutions(env.DB, [base]);
    expect(second.rowsWritten).toBe(0);
  });

  it("1 列変えると更新される", async () => {
    await upsertInstitutions(env.DB, [base]);
    const res = await upsertInstitutions(env.DB, [{ ...base, note: "改定" }]);
    expect(res.rowsWritten).toBeGreaterThanOrEqual(1);
    const row = await env.DB.prepare(`SELECT note FROM institutions WHERE id = ?`)
      .bind(INST_ID)
      .first<{ note: string }>();
    expect(row?.note).toBe("改定");
  });

  it("別の建物へ移すと building_id が更新される", async () => {
    const annexId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    await upsertBuildings(env.DB, [{ ...building, id: annexId, name: "赤羽会館別館" }]);
    await upsertInstitutions(env.DB, [base]);
    const res = await upsertInstitutions(env.DB, [{ ...base, building_id: annexId }]);
    expect(res.rowsWritten).toBeGreaterThanOrEqual(1);
    expect((await getInstitutionDetail(env.DB, INST_ID))?.building).toBe("赤羽会館別館");
  });

  it("JSON 列（fee_divisions 等）が round-trip する", async () => {
    await upsertInstitutions(env.DB, [base]);
    const row = await env.DB.prepare(
      `SELECT fee_divisions, weekday_usage_fee FROM institutions WHERE id = ?`
    )
      .bind(INST_ID)
      .first<{ fee_divisions: string; weekday_usage_fee: string }>();
    expect(JSON.parse(row!.fee_divisions)).toEqual(["FEE_DIVISION_MORNING"]);
    expect(JSON.parse(row!.weekday_usage_fee)).toEqual([
      { division: "FEE_DIVISION_MORNING", fee: 1000 },
    ]);
  });

  it("division_labels は未指定なら {}、指定すれば詳細 API まで round-trip する", async () => {
    await upsertInstitutions(env.DB, [base]);
    expect((await getInstitutionDetail(env.DB, INST_ID))?.division_labels).toEqual({});

    const labels = { RESERVATION_DIVISION_MORNING: "9:00-11:45" };
    const res = await upsertInstitutions(env.DB, [{ ...base, division_labels: labels }]);
    expect(res.rowsWritten).toBeGreaterThanOrEqual(1);
    expect((await getInstitutionDetail(env.DB, INST_ID))?.division_labels).toEqual(labels);
  });

  it("建物の欄は buildings から引かれ、建物を更新すると部屋の詳細にも出る", async () => {
    await upsertInstitutions(env.DB, [base]);
    await upsertBuildings(env.DB, [{ ...building, address: "北区赤羽南1-13-1" }]);
    expect(await getInstitutionDetail(env.DB, INST_ID)).toMatchObject({
      prefecture: "PREFECTURE_TOKYO",
      municipality: "MUNICIPALITY_KITA",
      building: "赤羽会館",
      building_kana: "アカバネカイカン",
      building_system_name: "赤羽会館",
      address: "北区赤羽南1-13-1",
    });
  });

  it("hall を付けると詳細 API の hall に出て、付けなければ null", async () => {
    await upsertInstitutions(env.DB, [base]);
    expect((await getInstitutionDetail(env.DB, INST_ID))?.hall).toBeNull();

    await upsertInstitutions(env.DB, [{ ...base, hall }]);
    expect((await getInstitutionDetail(env.DB, INST_ID))?.hall).toEqual(hall);
  });

  it("同じ hall の再送は rows_written = 0、1 列変えると更新される", async () => {
    await upsertInstitutions(env.DB, [{ ...base, hall }]);
    expect((await upsertInstitutions(env.DB, [{ ...base, hall }])).rowsWritten).toBe(0);

    const res = await upsertInstitutions(env.DB, [{ ...base, hall: { ...hall, seats: 650 } }]);
    expect(res.rowsWritten).toBeGreaterThanOrEqual(1);
    expect((await getInstitutionDetail(env.DB, INST_ID))?.hall?.seats).toBe(650);
  });

  it("hall を外して送ると halls の行を消す", async () => {
    await upsertInstitutions(env.DB, [{ ...base, hall }]);
    await upsertInstitutions(env.DB, [base]);
    expect((await getInstitutionDetail(env.DB, INST_ID))?.hall).toBeNull();
    const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM halls`).first<{ n: number }>();
    expect(row?.n).toBe(0);
  });

  it("練習に使えるかが詳細 API まで round-trip する", async () => {
    await upsertInstitutions(env.DB, [
      { ...base, is_available_practice: "AVAILABILITY_DIVISION_UNAVAILABLE" },
    ]);
    expect((await getInstitutionDetail(env.DB, INST_ID))?.is_available_practice).toBe(
      "AVAILABILITY_DIVISION_UNAVAILABLE"
    );
  });

  it("建物の欄を送ってきても無視する", async () => {
    await upsertInstitutions(env.DB, [{ ...base, building: "古い名前" } as Institution]);
    expect((await getInstitutionDetail(env.DB, INST_ID))?.building).toBe("赤羽会館");
  });
});

describe("upsertBuildings", () => {
  it("新規 insert 後、同一データ再送は rows_written = 0", async () => {
    const first = await upsertBuildings(env.DB, [building]);
    expect(first.rowsWritten).toBeGreaterThanOrEqual(1);
    const second = await upsertBuildings(env.DB, [building]);
    expect(second.rowsWritten).toBe(0);
  });

  it("予約システムの無い手動登録の建物は reservation_system が NULL で入る", async () => {
    await upsertBuildings(env.DB, [{ ...building, reservation_system: null }]);
    const row = await env.DB.prepare(`SELECT reservation_system FROM buildings WHERE id = ?`)
      .bind(BUILDING_ID)
      .first<{ reservation_system: string | null }>();
    expect(row?.reservation_system).toBeNull();
  });

  it("同じ予約システムで system_name が同じ別の建物を受け付ける", async () => {
    await upsertBuildings(env.DB, [building]);
    const annex = { ...building, id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", name: "赤羽会館別館" };
    const res = await upsertBuildings(env.DB, [annex]);
    expect(res.rowsWritten).toBeGreaterThanOrEqual(1);
  });
});

describe("institutions の schema 制約", () => {
  const OTHER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

  beforeEach(async () => {
    await upsertBuildings(env.DB, [building]);
  });

  it("enum 外の値は CHECK 制約で拒否される", async () => {
    await expect(
      upsertInstitutions(env.DB, [{ ...base, institution_size: "INSTITUTION_SIZE_HUGE" }])
    ).rejects.toThrow();
    await expect(
      upsertInstitutions(env.DB, [{ ...base, is_available_brass: "yes" }])
    ).rejects.toThrow();
  });

  it("存在しない building_id を指す部屋は外部キーで拒否される", async () => {
    await expect(
      upsertInstitutions(env.DB, [{ ...base, building_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" }])
    ).rejects.toThrow();
  });

  it("building_id の無い部屋は NOT NULL で拒否される", async () => {
    const { building_id: _b, ...withoutBuilding } = base;
    await expect(upsertInstitutions(env.DB, [withoutBuilding as Institution])).rejects.toThrow();
  });

  it("同じ建物で institution_system_name が重複する別 id は UNIQUE で拒否される", async () => {
    await upsertInstitutions(env.DB, [base]);
    await expect(upsertInstitutions(env.DB, [{ ...base, id: OTHER_ID }])).rejects.toThrow();
  });

  it("別の建物なら institution_system_name が同じでも受け付ける", async () => {
    const annexId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    await upsertBuildings(env.DB, [{ ...building, id: annexId, name: "赤羽会館別館" }]);
    await upsertInstitutions(env.DB, [base]);
    const res = await upsertInstitutions(env.DB, [{ ...base, id: OTHER_ID, building_id: annexId }]);
    expect(res.rowsWritten).toBeGreaterThanOrEqual(1);
  });

  it("system_name が空の施設（スクレイプ対象外の手動登録）は重複しても許容される", async () => {
    const manual = { ...base, institution_system_name: "" };
    await upsertInstitutions(env.DB, [manual]);
    const res = await upsertInstitutions(env.DB, [{ ...manual, id: OTHER_ID }]);
    expect(res.rowsWritten).toBeGreaterThanOrEqual(1);
  });
});

describe("holidays / 予算台帳", () => {
  it("upsertHolidays と recordScrapeRun / todayRowsWritten", async () => {
    await upsertHolidays(env.DB, [{ date: "2026-08-11", name: "山の日" }]);
    const h = await env.DB.prepare(`SELECT name FROM holidays WHERE date = ?`)
      .bind("2026-08-11")
      .first<{ name: string }>();
    expect(h?.name).toBe("山の日");

    await recordScrapeRun(env.DB, "tokyo-koutou", 100);
    await recordScrapeRun(env.DB, "tokyo-koutou", 20);
    await recordScrapeRun(env.DB, "tokyo-bunkyo", 50);
    expect(await todayRowsWritten(env.DB)).toBe(170);
  });

  it("recordScrapeRun は 35 日より古い台帳行を剪定し、新しい行は残す", async () => {
    await env.DB.prepare(
      `INSERT INTO daily_writes (run_date, reservation_system, fetched_at)
       VALUES (date('now', '-36 days'), 'tokyo-koutou', ''), (date('now', '-35 days'), 'tokyo-koutou', '')`
    ).run();

    await recordScrapeRun(env.DB, "tokyo-koutou", 100);

    const { results } = await env.DB.prepare(
      `SELECT CAST(julianday('now', 'start of day') - julianday(run_date) AS INTEGER) AS days_ago
       FROM daily_writes ORDER BY run_date`
    ).all();
    expect(results).toEqual([{ days_ago: 35 }, { days_ago: 0 }]);
  });

  it("当日の合計と剪定は、過去の台帳行を読まない", async () => {
    const SYSTEMS = 26;
    await env.DB.prepare(
      `WITH RECURSIVE d(n) AS (SELECT 0 UNION ALL SELECT n + 1 FROM d WHERE n < 35),
                      s(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < ?1)
       INSERT INTO daily_writes (run_date, reservation_system, fetched_at, rows_written)
       SELECT date('now', '-' || d.n || ' days'), 'system-' || s.n, '', 1 FROM d, s`
    )
      .bind(SYSTEMS)
      .run();

    const { db, rowsRead } = meteredDb();
    expect(await todayRowsWritten(db)).toBe(SYSTEMS);
    expect(rowsRead()).toBeLessThanOrEqual(SYSTEMS + 1);

    const recording = meteredDb();
    await recordScrapeRun(recording.db, "system-1", 1);
    expect(recording.rowsRead()).toBeLessThanOrEqual(5);
  });
});

function meteredDb() {
  let total = 0;
  const db = {
    prepare(sql: string) {
      const stmt = env.DB.prepare(sql);
      stmt.first = async () => {
        const result = await stmt.run();
        total += result.meta.rows_read;
        return result.results[0] as never;
      };
      return stmt;
    },
    async batch(stmts: D1PreparedStatement[]) {
      const results = await env.DB.batch(stmts);
      for (const result of results) total += result.meta.rows_read;
      return results;
    },
  } as D1Database;
  return { db, rowsRead: () => total };
}

const morningHits = async () => {
  const { items } = await searchReservations(
    env.DB,
    {
      startDate: "2026-08-01",
      endDate: "2026-08-01",
      isMorningVacant: true,
      isNewlyVacant: true,
    },
    []
  );
  return items.length;
};
const detail = async () => (await listInstitutionReservations(env.DB, INST_ID, {}, [])).items[0]!;
const newSlots = async () =>
  (await detail()).newly_vacant_divisions.map((d) => Number(d.split("_").at(-1)));
const setLegacy = (hoursAgo: number) =>
  env.DB.prepare(`UPDATE reservations SET slot_vacated_at = NULL, morning_vacated_at = ?`)
    .bind(new Date(Date.now() - hoursAgo * 3_600_000).toISOString())
    .run();

describe("同じ時間帯にコマが複数あるときの新着の空き", () => {
  const system = getReservationSystem("tokyo-katsushika");
  const save = async (...vacant: number[]) => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    const slots = [1, 2, 3, 4, 5].map((n) => [
      `RESERVATION_DIVISION_DIVISION_${n}`,
      vacant.includes(n) ? VACANT : FILLED,
    ]);
    const row = { institution_id: INST_ID, date: "2026-08-01" };
    return upsertReservations(
      env.DB,
      [{ ...row, reservation: Object.fromEntries(slots) as Record<string, string> }],
      system
    );
  };

  beforeEach(async () => {
    await upsertBuildings(env.DB, [
      {
        ...building,
        municipality: "MUNICIPALITY_KATSUSHIKA",
        reservation_system: "tokyo-katsushika",
      },
    ]);
    await upsertInstitutions(env.DB, [base]);
  });

  it("新しく空いたコマが埋まったら、前から空いているコマがあっても新着から外れる", async () => {
    await save(2);
    await save(2, 4);
    expect((await detail()).is_morning_newly_vacant).toBe(true);
    expect(await morningHits()).toBe(1);

    await save(2);
    expect((await detail()).is_morning_vacant).toBe(true);
    expect((await detail()).is_morning_newly_vacant).toBe(false);
    expect(await morningHits()).toBe(0);
  });

  it("2 コマが新しく空いて片方だけ埋まっても、もう片方は新着のまま残る", async () => {
    await save();
    await save(2, 4);
    expect(await newSlots()).toEqual([2, 4]);
    await save(2);
    expect(await newSlots()).toEqual([2]);
    expect(await morningHits()).toBe(1);
  });

  it("後から空いたコマが埋まったら、先に空いたコマの時刻に戻る", async () => {
    await save();
    await save(2);
    const first = await readVacatedAt();
    await save(2, 4);
    expect((await readVacatedAt())?.m).not.toBe(first?.m);
    await save(2);
    expect(await readVacatedAt()).toEqual(first);
  });

  it("前から空いているだけのコマは、同じ時間帯の別のコマが空いても新着にならない", async () => {
    await save(2);
    expect(await newSlots()).toEqual([]);
    await save(2, 4);
    expect(await newSlots()).toEqual([4]);
  });

  it("埋まったコマがまた空いたら、新着に戻る", async () => {
    await save(2, 4);
    await save(2);
    await save(2, 4);
    expect(await newSlots()).toEqual([4]);
  });

  it("コマごとの時刻がない既存の行は、時間帯の時刻で新着を判定する", async () => {
    await save(2, 4, 5);
    await setLegacy(1);
    expect(await newSlots()).toEqual([2, 4]);
    await setLegacy(48);
    expect(await newSlots()).toEqual([]);
  });

  it("コマごとの時刻がない既存の行を書き換えても、空いたままのコマは時間帯の時刻を引き継ぐ", async () => {
    await save(2);
    await setLegacy(1);
    const before = await readVacatedAt();
    await save(2, 5);
    expect((await readVacatedAt())?.m).toBe(before?.m);
    expect(await newSlots()).toEqual([2, 5]);

    await save(2);
    await setLegacy(48);
    await save(2, 4);
    expect(await newSlots()).toEqual([4]);
  });

  it("空きが増えても減っても入れ替わっても、書き込みは索引を含めて 2 行以内で、変化が無ければ 0 行", async () => {
    await save(2);
    const written = [];
    for (const vacant of [[2, 4], [2, 3, 4], [2, 3], [2, 4], [], [1]]) {
      written.push((await save(...vacant)).rowsWritten);
    }
    expect(Math.max(...written)).toBe(2);
    expect((await save(1)).rowsWritten).toBe(0);
  });
});
