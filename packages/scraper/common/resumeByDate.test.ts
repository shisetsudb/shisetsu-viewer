import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";

import { addDays, format, parseISO } from "date-fns";

import { collectPaginated, drainPaginationEvents, resetPaginationEvents } from "./paginate.ts";
import { resumeByDate } from "./resumeByDate.ts";

const DAYS_PER_PAGE = 14;
const iso = (date: Date) => format(date, "yyyy-MM-dd");
const period = (first: string, days: number) =>
  Array.from({ length: days }, (_, i) => iso(addDays(parseISO(first), i)));

type Step = "readDays" | "toItems" | "goNext" | "reopen";

function fakeSite(opts: {
  fails: (step: Step, shown: string) => boolean;
  today?: string;
  maxRecoveries?: number;
}) {
  let shown = "2026-12-20";
  const reopened: string[] = [];
  const step = (name: Step) => {
    if (opts.fails(name, shown)) throw new Error(`${name} failed`);
  };
  const collect = (maxPages: number) =>
    collectPaginated({
      maxPages,
      label: "施設",
      ...resumeByDate({
        ...(opts.maxRecoveries !== undefined && { maxRecoveries: opts.maxRecoveries }),
        async readDays() {
          step("readDays");
          return period(shown, DAYS_PER_PAGE);
        },
        datesOf: (days) => days,
        async toItems(days) {
          step("toItems");
          return days;
        },
        async goNext() {
          step("goNext");
          shown = iso(addDays(parseISO(shown), DAYS_PER_PAGE));
          return true;
        },
        async reopen(date) {
          reopened.push(iso(date));
          step("reopen");
          shown = opts.today && iso(date) < opts.today ? opts.today : iso(date);
        },
      }),
    });
  return { collect, reopened };
}

function failTimes(times: number, step: Step, shown: string) {
  let left = times;
  return (s: Step, at: string) => s === step && at === shown && left-- > 0;
}

const ALL = period("2026-12-20", DAYS_PER_PAGE * 4);

describe("resumeByDate", () => {
  beforeEach(() => {
    resetPaginationEvents();
    mock.method(console, "warn", () => {});
  });
  afterEach(() => mock.restoreAll());

  for (const [name, step, resumedFrom] of [
    ["時間帯の取得", "toItems", "2027-01-03"],
    ["表の読み取り", "readDays", "2027-01-03"],
    ["次の期間への移動", "goNext", "2027-01-17"],
  ] as const) {
    test(`${name}に途中で失敗しても、日付の重複も欠落もなく続きを取る`, async () => {
      const site = fakeSite({ fails: failTimes(1, step, "2027-01-03") });
      assert.deepEqual(await site.collect(4), ALL);
      assert.deepEqual(site.reopened, [resumedFrom]);
      assert.deepEqual(drainPaginationEvents(), []);
    });
  }

  test("失敗が無ければ検索し直さない", async () => {
    const site = fakeSite({ fails: () => false });
    assert.deepEqual(await site.collect(4), ALL);
    assert.deepEqual(site.reopened, []);
  });

  test("同じ期間で失敗し続けたら 3 回で諦め、それまでの期間を残して打ち切りを記録する", async () => {
    const site = fakeSite({ fails: failTimes(Infinity, "toItems", "2027-01-03") });
    assert.deepEqual(await site.collect(4), ALL.slice(0, DAYS_PER_PAGE));
    assert.equal(site.reopened.length, 3);
    const [event, ...rest] = drainPaginationEvents();
    assert.equal(rest.length, 0);
    assert.equal(event?.page, 2);
    assert.equal(event?.phase, "extract");
    assert.equal(event?.message, "toItems failed");
  });

  test("検索し直しに失敗しても、上限の 3 回目で成功すれば重複も欠落もなく続きを取る", async () => {
    const goNextFails = failTimes(1, "goNext", "2027-01-03");
    const reopenFails = failTimes(2, "reopen", "2027-01-03");
    const site = fakeSite({
      fails: (step, shown) => goNextFails(step, shown) || reopenFails(step, shown),
    });
    assert.deepEqual(await site.collect(4), ALL);
    assert.deepEqual(site.reopened, ["2027-01-17", "2027-01-17", "2027-01-17"]);
    assert.deepEqual(drainPaginationEvents(), []);
  });

  test("検索し直しの失敗と成功後の再失敗は、合わせて 3 回までしか検索し直さない", async () => {
    const reopenFails = failTimes(1, "reopen", "2026-12-20");
    const site = fakeSite({
      fails: (step, shown) =>
        reopenFails(step, shown) ||
        (step === "goNext" && shown === "2026-12-20") ||
        (step === "toItems" && shown === "2027-01-03"),
    });
    assert.deepEqual(await site.collect(4), ALL.slice(0, DAYS_PER_PAGE));
    assert.equal(site.reopened.length, 3);
    assert.equal(drainPaginationEvents()[0]?.message, "toItems failed");
  });

  test("検索し直しにも 3 回失敗したら、両方の原因を添えて打ち切りを記録する", async () => {
    const site = fakeSite({
      fails: (step, shown) => shown === "2027-01-03" && (step === "goNext" || step === "reopen"),
    });
    assert.deepEqual(await site.collect(4), ALL.slice(0, DAYS_PER_PAGE * 2));
    assert.equal(site.reopened.length, 3);
    const [event] = drainPaginationEvents();
    assert.equal(event?.phase, "goNext");
    assert.match(event?.message ?? "", /reopen failed[\s\S]*goNext failed/);
  });

  test("検索し直しの上限を指定すると、その回数で諦める", async () => {
    const site = fakeSite({
      fails: failTimes(Infinity, "toItems", "2027-01-03"),
      maxRecoveries: 5,
    });
    assert.deepEqual(await site.collect(4), ALL.slice(0, DAYS_PER_PAGE));
    assert.equal(site.reopened.length, 5);
  });

  test("別の日付から表示されたら、ずれた期間を取り込まずに打ち切る", async () => {
    const site = fakeSite({
      fails: failTimes(1, "toItems", "2026-12-20"),
      today: "2026-12-21",
    });
    assert.deepEqual(await site.collect(4), []);
    assert.equal(site.reopened.length, 1);
    assert.match(drainPaginationEvents()[0]?.message ?? "", /2026-12-20 から.*2026-12-21 から/);
  });

  test("最初の表を読めないときは、続きの日付が分からないので検索し直さない", async () => {
    const site = fakeSite({ fails: failTimes(1, "readDays", "2026-12-20") });
    assert.deepEqual(await site.collect(4), []);
    assert.deepEqual(site.reopened, []);
  });
});
