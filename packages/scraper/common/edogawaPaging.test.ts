import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test, type TestContext } from "node:test";

import { chromium } from "@playwright/test";
import { addDays, format, parseISO } from "date-fns";

import { scraper } from "../tokyo-edogawa/index.ts";
import { drainPaginationEvents, resetPaginationEvents } from "./paginate.ts";

const FIRST_DAY = "2026-12-20";
const DAYS_PER_PERIOD = 7;
const PERIODS = 4;
const DIVISIONS = ["午前", "午後", "夜間"];
const target = { facilityName: "タワーホール船堀", category: "大型文化施設" };

const HTML = `<!doctype html><meta charset="utf-8">
  <style>body.loading-indicator * { pointer-events: none }</style>
  <main></main>
  <script>
    const main = document.querySelector("main");
    let division = "全日", period = 0;
    const on = (id, handler) => (document.getElementById(id).onclick = handler);
    async function load(nextPeriod) {
      document.body.classList.add("loading-indicator");
      const res = await fetch("/table?division=" + division + "&period=" + nextPeriod);
      document.querySelector("table").innerHTML = await res.text();
      period = nextPeriod;
      document.body.classList.remove("loading-indicator");
    }
    main.innerHTML = '<button id="category">${target.category}</button>';
    on("category", () => {
      main.innerHTML = '<h2>施設選択</h2><label><input type="checkbox"><span>${target.facilityName}</span></label>' +
        '<button id="forward">次へ進む</button>';
      on("forward", () => {
        main.innerHTML = '<h2>施設別空き状況</h2><button id="filter">その他の条件で絞り込む</button>' +
          '<div id="otherCondition" hidden>${DIVISIONS.map((d) => `<label>${d}</label>`).join("")}</div>' +
          '<button id="show">表示</button><button id="next">次の期間</button><table></table>';
        on("filter", () => (document.getElementById("otherCondition").hidden ^= true));
        for (const l of document.querySelectorAll("label")) l.onclick = () => (division = l.textContent);
        on("show", () => load(0));
        on("next", () => load(period + 1));
        load(0);
      });
    });
  </script>`;

function tableHtml(division: string, period: number): string {
  const days = Array.from({ length: DAYS_PER_PERIOD }, (_, i) =>
    addDays(parseISO(FIRST_DAY), period * DAYS_PER_PERIOD + i)
  );
  const status = division === "午後" ? "空き" : "空きなし";
  return `<thead><tr><th>${format(days[0]!, "yyyy/M/d")}～</th><th>定員</th>
    ${days.map((d) => `<th>${format(d, "M/d")}</th>`).join("")}</tr></thead>
    <tbody><tr><td>大ホール</td><td>750</td>${days.map(() => `<td>${status}</td>`).join("")}</tr></tbody>`;
}

async function openFakeSite(
  t: TestContext,
  hangs: (division: string, period: number) => boolean,
  searchFails: (search: number) => boolean = () => false
) {
  // CI の unit テストの job には Playwright のブラウザが無いので、runner にある Chrome を使う。
  const browser = await chromium.launch({ channel: "chrome" }).catch((e: unknown) => {
    if (process.env.CI) throw e;
    return null;
  });
  if (!browser) return null;
  t.after(() => browser.close());

  const page = await browser.newPage();
  page.setDefaultTimeout(2_000);
  page.setDefaultNavigationTimeout(10_000);
  const waitForFunction = page.waitForFunction.bind(page);
  page.waitForFunction = ((fn: () => boolean, arg: unknown) =>
    waitForFunction(fn, arg, { timeout: 500 })) as typeof page.waitForFunction;

  let searches = 0;
  await page.context().route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/user/Home") {
      searches++;
      if (searchFails(searches)) return route.fulfill({ contentType: "text/html", body: "error" });
      return route.fulfill({ contentType: "text/html", body: HTML });
    }
    if (url.pathname !== "/table") return route.abort();
    const division = url.searchParams.get("division") ?? "";
    const period = Number(url.searchParams.get("period"));
    if (hangs(division, period)) return;
    await route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: tableHtml(division, period),
    });
  });
  return { page, searches: () => searches };
}

async function scrape(
  t: TestContext,
  hangs: (division: string, period: number) => boolean,
  searchFails: (search: number) => boolean = () => false
) {
  const site = await openFakeSite(t, hangs, searchFails);
  if (!site) return null;
  const page = await scraper.prepare(site.page, target);
  const extracted = await scraper.extract(page, target, PERIODS * DAYS_PER_PERIOD);
  const periodsOf = (division: string) =>
    extracted.filter((p) => p.division === division).map((p) => p.dates[0]);
  return {
    periods: Object.fromEntries(DIVISIONS.map((d) => [d, periodsOf(d)])),
    output: await scraper.transform(extracted, target),
    searches: site.searches(),
    events: drainPaginationEvents(),
  };
}

const ALL_PERIODS = ["12/20", "12/27", "1/3", "1/10"];

describe("江戸川区のページ送り", () => {
  beforeEach(() => {
    resetPaginationEvents();
    mock.method(console, "warn", () => {});
  });
  afterEach(() => mock.restoreAll());

  test("失敗が無ければ検索し直さない", async (t) => {
    const result = await scrape(t, () => false);
    if (!result) return t.skip("Chrome が無い");
    assert.deepEqual(result.periods, {
      午前: ALL_PERIODS,
      午後: ALL_PERIODS,
      夜間: ALL_PERIODS,
    });
    assert.equal(result.searches, 1);
  });

  test("次の期間の読み込みが 1 回終わらなくても、同じ区分の続きを重複も欠落もなく取る", async (t) => {
    let left = 1;
    const result = await scrape(t, (d, period) => d === "午後" && period === 2 && left-- > 0);
    if (!result) return t.skip("Chrome が無い");
    assert.deepEqual(result.periods, {
      午前: ALL_PERIODS,
      午後: ALL_PERIODS,
      夜間: ALL_PERIODS,
    });
    assert.equal(result.searches, 2);
    assert.deepEqual(result.events, []);
    assert.equal(result.output.length, PERIODS * DAYS_PER_PERIOD);
    assert.deepEqual(result.output.at(-1), {
      room_name: "大ホール",
      date: "2027-01-16",
      reservation: {
        RESERVATION_DIVISION_MORNING: "RESERVATION_STATUS_STATUS_2",
        RESERVATION_DIVISION_AFTERNOON: "RESERVATION_STATUS_VACANT",
        RESERVATION_DIVISION_EVENING: "RESERVATION_STATUS_STATUS_2",
      },
    });
  });

  test("検索し直しても届かなければ、打ち切りを 1 件だけ記録して次の区分に進む", async (t) => {
    const result = await scrape(t, (d, period) => d === "午後" && period === 2);
    if (!result) return t.skip("Chrome が無い");
    assert.deepEqual(result.periods, {
      午前: ALL_PERIODS,
      午後: ALL_PERIODS.slice(0, 2),
      夜間: ALL_PERIODS,
    });
    assert.equal(result.searches, 1 + 3 + 1);
    assert.deepEqual(
      result.events.map(({ label, page, phase }) => ({ label, page, phase })),
      [{ label: "タワーホール船堀 午後", page: 2, phase: "goNext" }]
    );
  });

  test("検索し直しの途中の送り直しで失敗しても、上限までは検索し直す", async (t) => {
    const failures = [3, 1, 2];
    const result = await scrape(t, (d, period) => {
      if (d !== "午後" || failures[0] !== period) return false;
      failures.shift();
      return true;
    });
    if (!result) return t.skip("Chrome が無い");
    assert.deepEqual(result.periods["午後"], ALL_PERIODS);
    assert.equal(result.searches, 1 + 3);
    assert.deepEqual(result.events, []);
  });

  test("打ち切ったあとの検索に 2 回失敗しても、次の区分を全期間取る", async (t) => {
    const result = await scrape(
      t,
      (d, period) => d === "午後" && period === 2,
      (search) => search === 5 || search === 6
    );
    if (!result) return t.skip("Chrome が無い");
    assert.deepEqual(result.periods, {
      午前: ALL_PERIODS,
      午後: ALL_PERIODS.slice(0, 2),
      夜間: ALL_PERIODS,
    });
    assert.equal(result.searches, 1 + 3 + 3);
    assert.equal(result.events.length, 1);
  });

  test("打ち切ったあとの検索に 3 回失敗したら、区分の欠けた結果を返さずに失敗する", async (t) => {
    const site = await openFakeSite(
      t,
      (d, period) => d === "午後" && period === 2,
      (search) => search >= 5
    );
    if (!site) return t.skip("Chrome が無い");
    const page = await scraper.prepare(site.page, target);
    await assert.rejects(scraper.extract(page, target, PERIODS * DAYS_PER_PERIOD), /Timeout/);
    assert.equal(site.searches(), 1 + 3 + 3);
  });
});
