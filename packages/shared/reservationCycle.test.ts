import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  RESERVATION_SYSTEMS,
  getRoomKind,
  resolveInstitutionRule,
  resolveRoomKindRule,
  type ReservationCycle,
  type ReservationSystemConfig,
  type RoomKindRules,
} from "./registry.ts";
import { getUpcomingSchedules, resolveCycleDate } from "./reservationCycle.ts";

const OTA_LIKE: ReservationCycle = {
  lottery: {
    start: { monthsBefore: 4, day: 16, time: "08:30" },
    end: { monthsBefore: 4, day: "last" },
    result: { monthsBefore: 3, day: 2, time: "08:30" },
  },
  firstComeStart: { monthsBefore: 3, day: 9, time: "08:30" },
  sourceUrl: "https://example.com/",
  checkedAt: "2026-12-18",
};

describe("resolveCycleDate", () => {
  it("年をまたいで利用月の n か月前の日付を返す", () => {
    assert.deepEqual(resolveCycleDate(2027, 2, { monthsBefore: 4, day: 16, time: "08:30" }), {
      date: "2026-10-16",
      time: "08:30",
    });
  });

  it("末日はその月の日数に合わせる", () => {
    assert.deepEqual(resolveCycleDate(2028, 6, { monthsBefore: 4, day: "last" }), {
      date: "2028-02-29",
    });
  });

  it("月にない日は末日に丸める", () => {
    assert.deepEqual(resolveCycleDate(2027, 6, { monthsBefore: 4, day: 31 }), {
      date: "2027-02-28",
    });
  });
});

const phaseOn = (today: string) => getUpcomingSchedules(OTA_LIKE, today, 1)[0]?.phase;

describe("resolveCycleDate の月別の例外", () => {
  const withYearEnd = {
    monthsBefore: 4,
    day: "last",
    exceptions: [{ month: 12, day: 28 }],
  } as const;

  it("計算した日付の月が例外の月なら、その日に置き換える", () => {
    assert.deepEqual(resolveCycleDate(2027, 4, withYearEnd), { date: "2026-12-28" });
  });

  it("例外の月でなければ規則どおり", () => {
    assert.deepEqual(resolveCycleDate(2027, 5, withYearEnd), { date: "2027-01-31" });
  });
});

describe("getUpcomingSchedules", () => {
  it("先着がまだ始まっていない利用月を近い順に返す", () => {
    const schedules = getUpcomingSchedules(OTA_LIKE, "2026-12-18", 3);
    assert.deepEqual(
      schedules.map((s) => s.usageMonth),
      ["2027-04", "2027-05", "2027-06"]
    );
    assert.deepEqual(schedules[0], {
      usageMonth: "2027-04",
      lottery: {
        start: { date: "2026-12-16", time: "08:30" },
        end: { date: "2026-12-31" },
        result: { date: "2027-01-02", time: "08:30" },
      },
      firstComeStart: { date: "2027-01-09", time: "08:30" },
      phase: "抽選受付中",
    });
  });

  it("今日の位置からフェーズを決める", () => {
    assert.equal(phaseOn("2026-12-10"), "受付前");
    assert.equal(phaseOn("2026-12-20"), "抽選受付中");
    assert.equal(phaseOn("2027-01-01"), "結果待ち");
    assert.equal(phaseOn("2027-01-05"), "先着受付前");
    assert.equal(phaseOn("2027-01-09"), "先着受付中");
  });

  it("抽選のない規則は先着の開始だけで決める", () => {
    const { lottery: _, ...firstComeOnly } = OTA_LIKE;
    const [schedule] = getUpcomingSchedules(firstComeOnly, "2026-12-18", 1);
    assert.equal(schedule?.lottery, undefined);
    assert.equal(schedule?.phase, "先着受付前");
  });
});

describe("resolveRoomKindRule", () => {
  const rules: RoomKindRules<string> = { default: "room", byRoomKind: { hall: "hall" } };

  it("種別の上書きがあればそれを使う", () => {
    assert.equal(resolveRoomKindRule(rules, "hall"), "hall");
  });

  it("種別がなければ既定値を使う", () => {
    assert.equal(resolveRoomKindRule(rules, undefined), "room");
    assert.equal(resolveRoomKindRule({ default: "room" }, "hall"), "room");
  });

  it("調べていない種別は既定値に落とさない", () => {
    assert.equal(
      resolveRoomKindRule({ default: "room", byRoomKind: { hall: null } }, "hall"),
      undefined
    );
  });

  it("ホールの情報がある部屋をホールとみなす", () => {
    assert.equal(getRoomKind({ hall: { seats: 100 } }), "hall");
    assert.equal(getRoomKind({ hall: null }), undefined);
    assert.equal(getRoomKind({}), undefined);
  });
});

describe("resolveInstitutionRule", () => {
  const rules: RoomKindRules<string> = {
    default: "room",
    byRoomKind: { hall: null },
    byInstitution: { excluded: null, verifiedHall: "hall" },
  };

  it("部屋の上書きを種別より優先する", () => {
    assert.equal(resolveInstitutionRule(rules, { id: "verifiedHall", hall: {} }), "hall");
  });

  it("上書きで null にした部屋は既定値に落とさない", () => {
    assert.equal(resolveInstitutionRule(rules, { id: "excluded", hall: null }), undefined);
  });

  it("上書きのない部屋は種別、既定値の順に引く", () => {
    assert.equal(resolveInstitutionRule(rules, { id: "other", hall: {} }), undefined);
    assert.equal(resolveInstitutionRule(rules, { id: "other", hall: null }), "room");
  });
});

describe("registry の予約サイクル", () => {
  const cycles = Object.values<ReservationSystemConfig>(RESERVATION_SYSTEMS).flatMap((system) =>
    system.reservationCycle
      ? [
          system.reservationCycle.default,
          ...Object.values(system.reservationCycle.byRoomKind ?? {}),
          ...Object.values(system.reservationCycle.byInstitution ?? {}),
        ]
          .filter((cycle): cycle is ReservationCycle => cycle != null)
          .map((cycle) => ({ key: system.key, cycle }))
      : []
  );

  it("出典 URL と YYYY-MM-DD の確認日を持つ", () => {
    for (const { key, cycle } of cycles) {
      assert.match(cycle.sourceUrl, /^https:\/\//, key);
      assert.match(cycle.checkedAt, /^\d{4}-\d{2}-\d{2}$/, key);
    }
  });

  it("抽選申込の開始・締切・結果・先着開始が時系列に並ぶ", () => {
    for (const { key, cycle } of cycles) {
      for (const s of getUpcomingSchedules(cycle, "2026-12-18", 12)) {
        const label = `${key} ${s.usageMonth}`;
        if (s.lottery) {
          assert.ok(s.lottery.start.date <= s.lottery.end.date, label);
          assert.ok(s.lottery.end.date <= s.lottery.result.date, label);
          assert.ok(s.lottery.result.date <= s.firstComeStart.date, label);
        }
      }
    }
  });

  it("大田区の 12 月の抽選申込は 28 日に締め切り、結果は 1 月 4 日から", () => {
    const [april] = getUpcomingSchedules(
      RESERVATION_SYSTEMS["tokyo-ota"].reservationCycle.default,
      "2026-12-29",
      1
    );
    assert.equal(april?.usageMonth, "2027-04");
    assert.deepEqual(april?.lottery?.end, { date: "2026-12-28" });
    assert.deepEqual(april?.lottery?.result, { date: "2027-01-04", time: "08:30" });
    assert.equal(april?.phase, "結果待ち");
  });

  it("文京区の 1 月の抽選は 4 日", () => {
    const [march] = getUpcomingSchedules(
      RESERVATION_SYSTEMS["tokyo-bunkyo"].reservationCycle.default,
      "2026-12-19",
      1
    );
    assert.equal(march?.usageMonth, "2027-03");
    assert.deepEqual(march?.lottery?.result, { date: "2027-01-04", time: "09:00" });
  });
});
