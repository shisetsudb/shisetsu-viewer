import { canonicalizeReservation, type ReservationSearchHit } from "@shisetsu-viewer/shared";
import { SELF, env } from "cloudflare:test";
import { SignJWT, exportJWK, generateKeyPair } from "jose";
import { beforeAll, describe, expect, it } from "vitest";

import { INSTITUTIONS, seed } from "./fixtures.ts";

const BASE = "https://api.test";
const KOUTOU_ROOM = INSTITUTIONS[0].id;
const KOUTOU_HALL = INSTITUTIONS[1].id;
const TOSHIMA_ROOM = INSTITUTIONS[2].id;

let privateKey: CryptoKey;

function daysFromToday(days: number): string {
  return new Date(Date.now() + 9 * 60 * 60 * 1000 + days * 86_400_000).toISOString().slice(0, 10);
}

function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

const VACANT = "RESERVATION_STATUS_VACANT";
const BOOKED = "RESERVATION_STATUS_STATUS_1";

async function insertReservation(
  institutionId: string,
  date: string,
  morning: string,
  morningVacatedAt: string | null
): Promise<void> {
  const reservation = canonicalizeReservation({
    RESERVATION_DIVISION_MORNING: morning,
    RESERVATION_DIVISION_AFTERNOON: BOOKED,
    RESERVATION_DIVISION_EVENING: BOOKED,
  });
  await env.DB.prepare(
    `INSERT INTO reservations (institution_id, date, reservation, morning_vacated_at) VALUES (?, ?, ?, ?)`
  )
    .bind(institutionId, date, reservation, morningVacatedAt)
    .run();
}

async function insertSplitAfternoon(institutionId: string, date: string, vacatedAt: string) {
  const reservation = canonicalizeReservation({
    RESERVATION_DIVISION_MORNING: BOOKED,
    RESERVATION_DIVISION_AFTERNOON_ONE: VACANT,
    RESERVATION_DIVISION_AFTERNOON_TWO: BOOKED,
    RESERVATION_DIVISION_EVENING: BOOKED,
  });
  await env.DB.prepare(
    `INSERT INTO reservations (institution_id, date, reservation, afternoon_vacated_at) VALUES (?, ?, ?, ?)`
  )
    .bind(institutionId, date, reservation, vacatedAt)
    .run();
}

const recently = () => new Date(Date.now() - 60 * 60 * 1000).toISOString();
const longAgo = () => new Date(Date.now() - 3 * 86_400_000).toISOString();

beforeAll(async () => {
  await seed(env.DB);
  const pair = await generateKeyPair("RS256", { extractable: true });
  privateKey = pair.privateKey;
  const pubJwk = await exportJWK(pair.publicKey);
  pubJwk.kid = "test-key";
  pubJwk.alg = "RS256";
  pubJwk.use = "sig";
  env.TEST_JWKS_JSON = JSON.stringify({ keys: [pubJwk] });

  await insertReservation(KOUTOU_ROOM, daysFromToday(3), VACANT, recently());
  await insertReservation(KOUTOU_HALL, daysFromToday(4), VACANT, recently());
  await insertReservation(KOUTOU_ROOM, daysFromToday(5), VACANT, longAgo());
  await insertReservation(KOUTOU_ROOM, daysFromToday(6), BOOKED, recently());
  await insertReservation(KOUTOU_ROOM, daysFromToday(-2), VACANT, recently());
  await insertReservation(TOSHIMA_ROOM, daysFromToday(3), VACANT, recently());
  await insertSplitAfternoon(TOSHIMA_ROOM, daysFromToday(8), recently());
});

async function tokenFor(sub: string, role = "user"): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ "https://app.shisetsudb.com/token/claims": { role } })
    .setProtectedHeader({ alg: "RS256", kid: "test-key" })
    .setSubject(sub)
    .setIssuer(`https://${env.AUTH0_DOMAIN}/`)
    .setAudience(env.AUTH0_AUDIENCE)
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(privateKey);
}

async function call(
  method: string,
  path: string,
  token: string | null,
  body?: unknown
): Promise<Response> {
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return SELF.fetch(`${BASE}${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

const rule = (overrides: Record<string, unknown> = {}) => ({
  municipality: "MUNICIPALITY_KOUTOU",
  institution_id: null,
  weekdays: [],
  divisions: [],
  ...overrides,
});

async function newVacancies(token: string): Promise<{ id: string; date: string }[]> {
  const res = await call("GET", "/v1/me/new-vacancies", token);
  expect(res.status).toBe(200);
  const { items } = (await res.json()) as { items: ReservationSearchHit[] };
  return items.map((h) => ({ id: h.institution.id, date: h.reservation.date }));
}

async function newFlags(token: string): Promise<[string, string, boolean[]][]> {
  const res = await call("GET", "/v1/me/new-vacancies", token);
  const { items } = (await res.json()) as { items: ReservationSearchHit[] };
  return items.map(({ institution, reservation: r }) => [
    institution.id,
    r.date,
    [r.is_morning_newly_vacant, r.is_afternoon_newly_vacant, r.is_evening_newly_vacant],
  ]);
}

async function rowCount(sub: string): Promise<number | undefined> {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM notification_rules WHERE sub = ?`)
    .bind(sub)
    .first<{ n: number }>();
  return row?.n;
}

describe("通知条件", () => {
  it("未ログインは 401、利用者でないロールは 403", async () => {
    expect((await call("GET", "/v1/me/notification-rules", null)).status).toBe(401);
    const anonymous = await tokenFor("auth0|anon", "anonymous");
    expect((await call("GET", "/v1/me/notification-rules", anonymous)).status).toBe(403);
    expect((await call("PUT", "/v1/me/notification-rules", anonymous, { items: [] })).status).toBe(
      403
    );
  });

  it("保存した条件を本人だけが読める", async () => {
    const alice = await tokenFor("auth0|alice");
    const bob = await tokenFor("auth0|bob");
    const put = await call("PUT", "/v1/me/notification-rules", alice, {
      items: [rule({ weekdays: [6, 0, 6], divisions: ["evening", "morning"] })],
    });
    expect(put.status).toBe(200);

    const mine = await call("GET", "/v1/me/notification-rules", alice);
    expect(await mine.json()).toEqual({
      items: [rule({ weekdays: [0, 6], divisions: ["morning", "evening"] })],
    });
    const others = await call("GET", "/v1/me/notification-rules", bob);
    expect(await others.json()).toEqual({ items: [] });
  });

  it("D1 には sub と条件だけが残る", async () => {
    const token = await tokenFor("auth0|columns");
    await call("PUT", "/v1/me/notification-rules", token, { items: [rule()] });
    const row = await env.DB.prepare(`SELECT * FROM notification_rules WHERE sub = ?`)
      .bind("auth0|columns")
      .first();
    expect(Object.keys(row ?? {}).sort()).toEqual(["rules", "sub", "updated_at"]);
  });

  it("不正な条件と上限超過は 400", async () => {
    const token = await tokenFor("auth0|invalid");
    const cases = [
      { items: [rule({ municipality: "MUNICIPALITY_NOWHERE" })] },
      { items: [rule({ weekdays: [7] })] },
      { items: [rule({ divisions: ["night"] })] },
      { items: [rule({ institution_id: "not-an-id" })] },
      { items: Array.from({ length: 11 }, () => rule()) },
      { rules: [] },
    ];
    for (const body of cases) {
      expect((await call("PUT", "/v1/me/notification-rules", token, body)).status).toBe(400);
    }
  });

  it("DELETE と空の保存で行が消える", async () => {
    const token = await tokenFor("auth0|leaver");

    await call("PUT", "/v1/me/notification-rules", token, { items: [rule()] });
    expect(await rowCount("auth0|leaver")).toBe(1);
    expect((await call("DELETE", "/v1/me/notification-rules", token)).status).toBe(204);
    expect(await rowCount("auth0|leaver")).toBe(0);

    await call("PUT", "/v1/me/notification-rules", token, { items: [rule()] });
    await call("PUT", "/v1/me/notification-rules", token, { items: [] });
    expect(await rowCount("auth0|leaver")).toBe(0);
  });
});

const katsushika = (divisions: string[]) =>
  rule({ municipality: "MUNICIPALITY_KATSUSHIKA", divisions });

describe("GET /v1/me/new-vacancies", () => {
  it("条件が無ければ空", async () => {
    expect(await newVacancies(await tokenFor("auth0|no-rules"))).toEqual([]);
  });

  it("区の条件では、その区で 24 時間以内に空いた今日以降の枠だけを返す", async () => {
    const token = await tokenFor("auth0|koutou");
    await call("PUT", "/v1/me/notification-rules", token, { items: [rule()] });
    expect(await newVacancies(token)).toEqual([
      { id: KOUTOU_ROOM, date: daysFromToday(3) },
      { id: KOUTOU_HALL, date: daysFromToday(4) },
    ]);
  });

  it("施設・曜日・時間帯で絞り込める", async () => {
    const token = await tokenFor("auth0|narrow");
    await call("PUT", "/v1/me/notification-rules", token, {
      items: [rule({ institution_id: KOUTOU_HALL })],
    });
    expect(await newVacancies(token)).toEqual([{ id: KOUTOU_HALL, date: daysFromToday(4) }]);

    await call("PUT", "/v1/me/notification-rules", token, {
      items: [rule({ weekdays: [weekdayOf(daysFromToday(3))] })],
    });
    expect(await newVacancies(token)).toEqual([{ id: KOUTOU_ROOM, date: daysFromToday(3) }]);

    await call("PUT", "/v1/me/notification-rules", token, {
      items: [rule({ divisions: ["evening"] })],
    });
    expect(await newVacancies(token)).toEqual([]);
  });

  it("複数の条件に合う枠は 1 件にまとめ、日付順に並べる", async () => {
    const token = await tokenFor("auth0|multi");
    await call("PUT", "/v1/me/notification-rules", token, {
      items: [
        rule({ municipality: "MUNICIPALITY_TOSHIMA" }),
        rule(),
        rule({ institution_id: KOUTOU_ROOM }),
      ],
    });
    expect(await newVacancies(token)).toEqual([
      { id: KOUTOU_ROOM, date: daysFromToday(3) },
      { id: TOSHIMA_ROOM, date: daysFromToday(3) },
      { id: KOUTOU_HALL, date: daysFromToday(4) },
      { id: TOSHIMA_ROOM, date: daysFromToday(8) },
    ]);
  });

  it("2 コマに分かれた時間帯は、片方のコマだけ空いても返す", async () => {
    const token = await tokenFor("auth0|split");
    await call("PUT", "/v1/me/notification-rules", token, {
      items: [rule({ municipality: "MUNICIPALITY_TOSHIMA", divisions: ["afternoon"] })],
    });
    expect(await newVacancies(token)).toEqual([{ id: TOSHIMA_ROOM, date: daysFromToday(8) }]);
  });

  describe("1 時間ごとのコマで予約を持つ区", () => {
    const ROOM = "33333333-3333-4333-8333-333333333333";
    const BUILDING = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const date = daysFromToday(3);

    beforeAll(async () => {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO buildings
             (id, prefecture, municipality, name, kana, system_name, address, reservation_system)
           VALUES (?, 'PREFECTURE_TOKYO', 'MUNICIPALITY_KATSUSHIKA', '会館', 'かいかん', 'k', '', 'tokyo-katsushika')`
        ).bind(BUILDING),
        env.DB.prepare(
          `INSERT INTO institutions (id, building_id, institution, institution_kana, institution_system_name)
           VALUES (?, ?, '音楽室', 'おんがくしつ', 'o')`
        ).bind(ROOM, BUILDING),
        env.DB.prepare(
          `INSERT INTO reservations
             (institution_id, date, reservation, morning_vacated_at, evening_vacated_at)
           VALUES (?1, ?2, ?3, ?4, ?4)`
        ).bind(
          ROOM,
          date,
          canonicalizeReservation({
            RESERVATION_DIVISION_DIVISION_4: VACANT,
            RESERVATION_DIVISION_DIVISION_5: BOOKED,
            RESERVATION_DIVISION_DIVISION_11: VACANT,
          }),
          recently()
        ),
      ]);
    });

    it("コマの時刻に合う時間帯の条件で返し、印は条件の時間帯にだけ付ける", async () => {
      const token = await tokenFor("auth0|hourly");
      const save = (items: unknown[]) => call("PUT", "/v1/me/notification-rules", token, { items });

      await save([katsushika(["evening"])]);
      expect(await newFlags(token)).toEqual([[ROOM, date, [false, false, true]]]);
      await save([katsushika(["afternoon"])]);
      expect(await newFlags(token)).toEqual([]);
      await save([katsushika(["evening"]), katsushika(["morning"])]);
      expect(await newFlags(token)).toEqual([[ROOM, date, [true, false, true]]]);
    });

    it("予約検索と施設詳細でも、コマの時刻で午前・午後・夜間の空きを判定する", async () => {
      const token = await tokenFor("auth0|hourly-search");
      const search = async (flag: string) => {
        const res = await call(
          "GET",
          `/v1/reservations/search?startDate=${date}&endDate=${date}&municipality=MUNICIPALITY_KATSUSHIKA&${flag}=true`,
          token
        );
        expect(res.status).toBe(200);
        return ((await res.json()) as { items: unknown[] }).items.length;
      };
      expect(await search("isMorningVacant")).toBe(1);
      expect(await search("isAfternoonVacant")).toBe(0);
      expect(await search("isEveningVacant")).toBe(1);

      const detail = await call("GET", `/v1/institutions/${ROOM}/reservations`, token);
      const { items } = (await detail.json()) as { items: Record<string, unknown>[] };
      expect(items[0]).toMatchObject({
        is_morning_vacant: true,
        is_afternoon_vacant: false,
        is_evening_vacant: true,
      });
    });
  });

  it("上限を超えたら、日付の近い枠を残す", async () => {
    const statements = Array.from({ length: 101 }, (_, i) =>
      env.DB.prepare(
        `INSERT INTO reservations (institution_id, date, reservation, morning_vacated_at)
         VALUES (?, ?, ?, ?)`
      ).bind(
        i === 100 ? TOSHIMA_ROOM : KOUTOU_ROOM,
        daysFromToday(i === 100 ? 20 : 100 + i),
        canonicalizeReservation({ RESERVATION_DIVISION_MORNING: VACANT }),
        recently()
      )
    );
    await env.DB.batch(statements);
    const token = await tokenFor("auth0|overflow");
    await call("PUT", "/v1/me/notification-rules", token, {
      items: [rule(), rule({ municipality: "MUNICIPALITY_TOSHIMA" })],
    });
    const items = await newVacancies(token);
    expect(items).toHaveLength(100);
    expect(items).toContainEqual({ id: TOSHIMA_ROOM, date: daysFromToday(20) });
    expect(items).toEqual(items.toSorted((a, b) => a.date.localeCompare(b.date)));
  });
});
