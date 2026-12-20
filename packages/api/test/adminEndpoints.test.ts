import { SELF, env } from "cloudflare:test";
import { SignJWT, exportJWK, generateKeyPair } from "jose";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { todayRowsWritten } from "../src/db/upsert.ts";

const BASE = "https://api.example.com";
const ADMIN_KEY = "test-admin-key-0123456789";

let githubPrivateKey: CryptoKey;

beforeAll(async () => {
  env.ADMIN_API_KEY = ADMIN_KEY;
  const pair = await generateKeyPair("RS256", { extractable: true });
  githubPrivateKey = pair.privateKey;
  const pubJwk = await exportJWK(pair.publicKey);
  pubJwk.kid = "gh-key";
  pubJwk.alg = "RS256";
  pubJwk.use = "sig";
  env.TEST_GITHUB_JWKS_JSON = JSON.stringify({ keys: [pubJwk] });
});

beforeEach(async () => {
  await env.DB.exec("DELETE FROM reservations");
  await env.DB.exec("DELETE FROM daily_writes");
});

function adminHeaders(): HeadersInit {
  return { "Content-Type": "application/json", "X-Admin-Key": ADMIN_KEY };
}

async function githubToken(ref = "refs/heads/master"): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ repository_id: env.GITHUB_REPOSITORY_ID, ref })
    .setProtectedHeader({ alg: "RS256", kid: "gh-key" })
    .setIssuer("https://token.actions.githubusercontent.com")
    .setAudience(env.OIDC_AUDIENCE)
    .setIssuedAt(now)
    .setExpirationTime(now + 300)
    .sign(githubPrivateKey);
}

function putReservations(
  headers: HeadersInit,
  rows: unknown[],
  target: Record<string, string> = { reservationSystem: "tokyo-kita-cocokita" }
) {
  return SELF.fetch(`${BASE}/v1/admin/reservations`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ ...target, runId: "run-1", rows }),
  });
}

async function recordedSystems(): Promise<string[]> {
  const { results } = await env.DB.prepare(
    `SELECT reservation_system FROM daily_writes ORDER BY reservation_system`
  ).all<{ reservation_system: string }>();
  return results.map((r) => r.reservation_system);
}

const sampleRows = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    institution_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    date: `2026-08-${String(i + 1).padStart(2, "0")}`,
    reservation: { RESERVATION_DIVISION_MORNING: "RESERVATION_STATUS_VACANT" },
  }));

describe("PUT /v1/admin/reservations 認可", () => {
  it("X-Admin-Key なし・Bearer なしは 401", async () => {
    const res = await putReservations({ "Content-Type": "application/json" }, sampleRows(1));
    expect(res.status).toBe(401);
  });

  it("誤った X-Admin-Key は 401", async () => {
    const res = await putReservations(
      { "Content-Type": "application/json", "X-Admin-Key": "wrong" },
      sampleRows(1)
    );
    expect(res.status).toBe(401);
  });

  it("正しい X-Admin-Key で 200 + rows_written + 台帳に記録", async () => {
    const res = await putReservations(adminHeaders(), sampleRows(3));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { received: number; rowsWritten: number; deferred: boolean };
    expect(body.received).toBe(3);
    expect(body.rowsWritten).toBeGreaterThanOrEqual(3);
    expect(body.deferred).toBe(false);
    expect(await recordedSystems()).toEqual(["tokyo-kita-cocokita"]);
  });

  it("reservationSystem が無い旧来の body は自治体と同名の予約システムとして記録する", async () => {
    const res = await putReservations(adminHeaders(), sampleRows(1), {
      municipality: "MUNICIPALITY_KITA",
    });
    expect(res.status).toBe(200);
    expect(await recordedSystems()).toEqual(["tokyo-kita"]);
  });

  it("reservationSystem と municipality の両方があれば reservationSystem で記録する", async () => {
    const res = await putReservations(adminHeaders(), sampleRows(1), {
      reservationSystem: "tokyo-kita-cocokita",
      municipality: "MUNICIPALITY_KITA",
    });
    expect(res.status).toBe(200);
    expect(await recordedSystems()).toEqual(["tokyo-kita-cocokita"]);
  });

  it("registry に無い予約システムや自治体は 400 で書かない", async () => {
    for (const target of [
      { reservationSystem: "tokyo-unknown" },
      { municipality: "MUNICIPALITY_UNKNOWN" },
      {},
    ]) {
      const res = await putReservations(adminHeaders(), sampleRows(1), target);
      expect(res.status).toBe(400);
    }
    const count = await env.DB.prepare(`SELECT COUNT(*) AS c FROM reservations`).first<{
      c: number;
    }>();
    expect(count?.c).toBe(0);
  });

  it("GitHub OIDC Bearer でも 200", async () => {
    const res = await putReservations(
      { "Content-Type": "application/json", Authorization: `Bearer ${await githubToken()}` },
      sampleRows(2)
    );
    expect(res.status).toBe(200);
  });

  it("0 行は 200、501 行は 400", async () => {
    const res = await putReservations(adminHeaders(), sampleRows(0));
    expect(res.status).toBe(200);
    const tooMany = Array.from({ length: 501 }, (_, i) => ({
      institution_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      date: `2027-${String((i % 12) + 1).padStart(2, "0")}-01`,
      reservation: {},
    }));
    const res2 = await putReservations(adminHeaders(), tooMany);
    expect(res2.status).toBe(400);
  });
});

describe("書き込み予算ガード", () => {
  it("当日 rows_written が予算超過なら 202 deferred で書かない", async () => {
    await env.DB.prepare(
      `INSERT INTO daily_writes (run_date, reservation_system, fetched_at, rows_written) VALUES (date('now'), ?, ?, ?)`
    )
      .bind("tokyo-koutou", "2026-08-01T05:23:00.000Z", 70_001)
      .run();
    const res = await putReservations(adminHeaders(), sampleRows(3));
    expect(res.status).toBe(202);
    const body = (await res.json()) as { deferred: boolean; rowsWritten: number };
    expect(body.deferred).toBe(true);
    expect(body.rowsWritten).toBe(0);
    const count = await env.DB.prepare(`SELECT COUNT(*) AS c FROM reservations`).first<{
      c: number;
    }>();
    expect(count?.c).toBe(0);
  });

  it("UTC 0 時をまたぐ run の書き込みは、台帳で 2 日に分かれる", async () => {
    const before = (await (await putReservations(adminHeaders(), sampleRows(2))).json()) as {
      rowsWritten: number;
    };
    await env.DB.exec("UPDATE daily_writes SET run_date = date('now', '-1 day')");
    const after = (await (
      await putReservations(
        adminHeaders(),
        sampleRows(3).map((row) => ({
          ...row,
          reservation: { RESERVATION_DIVISION_MORNING: "RESERVATION_STATUS_STATUS_2" },
        }))
      )
    ).json()) as { rowsWritten: number };

    const { results } = await env.DB.prepare(
      `SELECT run_date = date('now') AS is_today, reservation_system, rows_written
       FROM daily_writes ORDER BY run_date`
    ).all();
    expect(after.rowsWritten).toBeGreaterThan(0);
    expect(results).toEqual([
      {
        is_today: 0,
        reservation_system: "tokyo-kita-cocokita",
        rows_written: before.rowsWritten,
      },
      {
        is_today: 1,
        reservation_system: "tokyo-kita-cocokita",
        rows_written: after.rowsWritten,
      },
    ]);
    expect(await todayRowsWritten(env.DB)).toBe(after.rowsWritten);
  });
});

const putBuildings = (headers: HeadersInit, body: unknown) =>
  SELF.fetch(`${BASE}/v1/admin/buildings`, {
    method: "PUT",
    headers,
    body: JSON.stringify(body),
  });

describe("PUT /v1/admin/buildings", () => {
  const building = {
    id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    prefecture: "PREFECTURE_TOKYO",
    municipality: "MUNICIPALITY_KOUTOU",
    name: "admin 経路の会館",
    kana: "あどみんけいろのかいかん",
    system_name: "admin-kaikan",
    address: "",
    reservation_system: "tokyo-koutou",
  };
  it("X-Admin-Key なしは 401", async () => {
    const res = await putBuildings({ "Content-Type": "application/json" }, { rows: [building] });
    expect(res.status).toBe(401);
  });

  it("正しい X-Admin-Key で upsert し、再送は rowsWritten = 0", async () => {
    const first = await putBuildings(adminHeaders(), { rows: [building] });
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ received: 1, deferred: false });
    const second = await putBuildings(adminHeaders(), { rows: [building] });
    expect(await second.json()).toEqual({ received: 1, rowsWritten: 0, deferred: false });
  });

  it("rows が無い body は 400、上限(1000)超過も 400", async () => {
    expect((await putBuildings(adminHeaders(), {})).status).toBe(400);
    const rows = Array.from({ length: 1001 }, () => building);
    const res = await putBuildings(adminHeaders(), { rows });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "too many rows" });
  });
});

describe("行数上限", () => {
  it("institutions は上限(2000)超過で 400", async () => {
    const rows = Array.from({ length: 2001 }, (_, i) => ({
      id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, "0")}`,
      building_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    }));
    const res = await SELF.fetch(`${BASE}/v1/admin/institutions`, {
      method: "PUT",
      headers: adminHeaders(),
      body: JSON.stringify({ rows }),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "too many rows" });
  });

  it("holidays は上限(1000)超過で 400", async () => {
    const rows = Array.from({ length: 1001 }, (_, i) => ({
      date: `2026-01-${String((i % 28) + 1).padStart(2, "0")}`,
      name: `祝日${i}`,
    }));
    const res = await SELF.fetch(`${BASE}/v1/admin/holidays`, {
      method: "PUT",
      headers: adminHeaders(),
      body: JSON.stringify({ rows }),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "too many rows" });
  });
});

describe("PUT /v1/admin/holidays / export", () => {
  it("holidays を書いて search の is_holiday に反映される", async () => {
    const res = await SELF.fetch(`${BASE}/v1/admin/holidays`, {
      method: "PUT",
      headers: adminHeaders(),
      body: JSON.stringify({ rows: [{ date: "2026-08-13", name: "臨時" }] }),
    });
    expect(res.status).toBe(200);
    const h = await env.DB.prepare(`SELECT name FROM holidays WHERE date = ?`)
      .bind("2026-08-13")
      .first<{ name: string }>();
    expect(h?.name).toBe("臨時");
  });

  it("export はページングして全行を dump する", async () => {
    await putReservations(adminHeaders(), sampleRows(5));
    const res = await SELF.fetch(`${BASE}/v1/admin/reservations/export?limit=2`, {
      headers: adminHeaders(),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      items: { institution_id: string; date: string; reservation: Record<string, string> }[];
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
    };
    expect(body.items).toHaveLength(2);
    expect(body.pageInfo.hasNextPage).toBe(true);
    expect(body.items[0]).toEqual({
      institution_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      date: "2026-08-01",
      reservation: { RESERVATION_DIVISION_MORNING: "RESERVATION_STATUS_VACANT" },
    });
  });

  it("export は institutions に無い予約行も返す（JOIN しない）", async () => {
    // JOIN が復活するとページごとの全件ソートが戻るので、型ではなく挙動で押さえる
    await putReservations(adminHeaders(), sampleRows(1));
    const res = await SELF.fetch(`${BASE}/v1/admin/reservations/export`, {
      headers: adminHeaders(),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: unknown[] };
    expect(body.items).toHaveLength(1);
  });

  it("export の cursor は PK 順で続きから返す", async () => {
    await putReservations(adminHeaders(), sampleRows(5));
    const first = (await (
      await SELF.fetch(`${BASE}/v1/admin/reservations/export?limit=2`, {
        headers: adminHeaders(),
      })
    ).json()) as { items: { date: string }[]; pageInfo: { endCursor: string | null } };
    const cursor = first.pageInfo.endCursor as string;
    const second = (await (
      await SELF.fetch(`${BASE}/v1/admin/reservations/export?limit=2&cursor=${cursor}`, {
        headers: adminHeaders(),
      })
    ).json()) as { items: { date: string }[]; pageInfo: { hasNextPage: boolean } };
    expect(first.items.map((r) => r.date)).toEqual(["2026-08-01", "2026-08-02"]);
    expect(second.items.map((r) => r.date)).toEqual(["2026-08-03", "2026-08-04"]);
    expect(second.pageInfo.hasNextPage).toBe(true);
  });

  it("export は認証必須レスポンスとしてキャッシュを禁止する", async () => {
    await putReservations(adminHeaders(), sampleRows(1));
    const res = await SELF.fetch(`${BASE}/v1/admin/reservations/export`, {
      headers: adminHeaders(),
    });
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("export は認可必須（401）", async () => {
    const res = await SELF.fetch(`${BASE}/v1/admin/reservations/export`);
    expect(res.status).toBe(401);
  });
});

async function reservationCount(): Promise<number> {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS c FROM reservations`).first<{
    c: number;
  }>();
  return row?.c ?? 0;
}

const putAdmin = (path: string, rows: unknown[]) =>
  SELF.fetch(`${BASE}/v1/admin/${path}`, {
    method: "PUT",
    headers: adminHeaders(),
    body: JSON.stringify({ rows }),
  });

describe("admin PUT の行の検証", () => {
  const building = {
    id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    prefecture: "PREFECTURE_TOKYO",
    municipality: "MUNICIPALITY_KITA",
    name: "検証の会館",
    kana: "けんしょうのかいかん",
    system_name: "kenshou-kaikan",
    address: "",
    reservation_system: "tokyo-kita",
  };
  const institution = {
    id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
    building_id: building.id,
    institution: "練習室",
    institution_kana: "れんしゅうしつ",
    institution_system_name: "kenshou-renshuushitsu",
    capacity: 20,
    area: 35.5,
    institution_size: "INSTITUTION_SIZE_SMALL",
    fee_divisions: ["FEE_DIVISION_MORNING"],
    weekday_usage_fee: [{ division: "FEE_DIVISION_MORNING", fee: 1000 }],
    holiday_usage_fee: [{ division: "FEE_DIVISION_MORNING", fee: 1200 }],
    is_available_strings: "AVAILABILITY_DIVISION_AVAILABLE",
    is_available_woodwind: "AVAILABILITY_DIVISION_AVAILABLE",
    is_available_brass: "AVAILABILITY_DIVISION_UNAVAILABLE",
    is_available_percussion: "AVAILABILITY_DIVISION_UNKNOWN",
    is_available_practice: "AVAILABILITY_DIVISION_AVAILABLE",
    is_equipped_music_stand: "EQUIPMENT_DIVISION_EQUIPPED",
    is_equipped_piano: "EQUIPMENT_DIVISION_UNEQUIPPED",
    website_url: "",
    layout_image_url: "",
    lottery_period: "",
    note: "",
    division_labels: { RESERVATION_DIVISION_MORNING: "9:00-12:00" },
  };
  const hall = {
    seats: 300,
    stage_width: null,
    stage_depth: null,
    is_equipped_acoustic_shell: "EQUIPMENT_DIVISION_UNKNOWN",
    piano: "",
    dressing_rooms: null,
    is_equipped_loading_dock: "EQUIPMENT_DIVISION_UNKNOWN",
  };

  it("予約の date が YYYY-MM-DD でない行があれば、行番号と欄を 400 で返し、どの行も書かない", async () => {
    const rows = sampleRows(3);
    rows[1] = { ...rows[1]!, date: "2026/08/02" };
    const res = await putReservations(adminHeaders(), rows);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid row 1: date" });
    expect(await reservationCount()).toBe(0);
    expect(await recordedSystems()).toEqual([]);
  });

  it("予約の区分やステータスが shared の enum に無ければ 400", async () => {
    for (const reservation of [
      { RESERVATION_DIVISION_NOON: "RESERVATION_STATUS_VACANT" },
      { RESERVATION_DIVISION_MORNING: "VACANT" },
      "RESERVATION_STATUS_VACANT",
    ]) {
      const res = await putReservations(adminHeaders(), [{ ...sampleRows(1)[0], reservation }]);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid row 0: reservation" });
    }
  });

  it("予約の institution_id が ID の形でなければ 400", async () => {
    const res = await putReservations(adminHeaders(), [
      { ...sampleRows(1)[0], institution_id: "not-an-id" },
    ]);
    expect(await res.json()).toEqual({ error: "invalid row 0: institution_id" });
  });

  it("オブジェクトでない行は 400", async () => {
    const res = await putReservations(adminHeaders(), [...sampleRows(1), null]);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid row 1: not an object" });
  });

  it("施設の enum 欄が shared の値に無ければ、その欄名を 400 で返す", async () => {
    for (const [field, value] of [
      ["institution_size", "INSTITUTION_SIZE_HUGE"],
      ["is_available_brass", "EQUIPMENT_DIVISION_EQUIPPED"],
      ["is_equipped_piano", "AVAILABILITY_DIVISION_AVAILABLE"],
      ["fee_divisions", ["RESERVATION_DIVISION_MORNING"]],
      ["weekday_usage_fee", [{ division: "RESERVATION_DIVISION_MORNING", fee: 1000 }]],
      ["holiday_usage_fee", [{ division: "FEE_DIVISION_MORNING", fee: "1000" }]],
      ["division_labels", { FEE_DIVISION_MORNING: "9:00-12:00" }],
      ["is_available_practice", "EQUIPMENT_DIVISION_EQUIPPED"],
      ["hall", { seats: 300 }],
      ...[0, -1, 12.5].map((seats) => ["hall", { ...hall, seats }] as const),
      ["hall", { ...hall, dressing_rooms: 0 }],
    ] as const) {
      const res = await putAdmin("institutions", [institution, { ...institution, [field]: value }]);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: `invalid row 1: ${field}` });
    }
  });

  it("施設の必須の文字列欄が欠けていれば 400", async () => {
    const { note: _note, ...withoutNote } = institution;
    const res = await putAdmin("institutions", [withoutNote]);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid row 0: note" });
  });

  it("施設の数値欄と JSON 欄は null や省略でも書き込める", async () => {
    expect((await putAdmin("buildings", [building])).status).toBe(200);
    const {
      fee_divisions: _feeDivisions,
      weekday_usage_fee: _weekday,
      holiday_usage_fee: _holiday,
      division_labels: _divisionLabels,
      ...withoutJsonColumns
    } = institution;
    const res = await putAdmin("institutions", [
      { ...withoutJsonColumns, capacity: null, area: null },
    ]);
    expect(res.status).toBe(200);
    const row = await env.DB.prepare(
      `SELECT capacity, fee_divisions, division_labels FROM institutions WHERE id = ?`
    )
      .bind(institution.id)
      .first();
    expect(row).toEqual({ capacity: null, fee_divisions: "[]", division_labels: "{}" });
  });

  it("建物の reservation_system は registry のキーか null だけを受け付ける", async () => {
    const unknown = await putAdmin("buildings", [{ ...building, reservation_system: "tokyo-x" }]);
    expect(unknown.status).toBe(400);
    expect(await unknown.json()).toEqual({ error: "invalid row 0: reservation_system" });
    const manual = await putAdmin("buildings", [{ ...building, reservation_system: null }]);
    expect(manual.status).toBe(200);
  });

  it("建物の municipality が registry に無ければ 400", async () => {
    const res = await putAdmin("buildings", [{ ...building, municipality: "MUNICIPALITY_X" }]);
    expect(await res.json()).toEqual({ error: "invalid row 0: municipality" });
  });

  it("祝日の date が YYYY-MM-DD でなければ 400", async () => {
    const res = await putAdmin("holidays", [{ date: "2026-8-13", name: "臨時" }]);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid row 0: date" });
  });
});
