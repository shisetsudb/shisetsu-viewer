import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test, type TestContext } from "node:test";

import { chromium, type Page } from "@playwright/test";
import { addDays, format, parseISO } from "date-fns";

import { scraper } from "../tokyo-katsushika/index.ts";
import { drainPaginationEvents, resetPaginationEvents } from "./paginate.ts";

const TODAY = "2026-12-30";
const PAGES = 10;
const FAILED_DAY = 9;
const target = { facilityName: "四つ木地区センター", roomNames: ["活動室"] };

const MENU = ["施設の空き状況", "複合検索", "館", target.facilityName]
  .map((name) => `<a href="#">${name}</a>`)
  .concat('<a href="day?offset=0">検索を開始する</a>')
  .join("");
const ERROR_PAGE = "<p>お探しのページを表示できません</p>";

function isoDate(offset: number): string {
  return format(addDays(parseISO(TODAY), offset), "yyyy-MM-dd");
}

function dayHtml(offset: number): string {
  return `<table class="akitablelist">
      <tr><th>${format(parseISO(isoDate(offset)), "yyyy年M月d日")}</th><th>午前<br>900-1200</th></tr>
      <tr><th>活動室</th><td><img src="image/lw_emptybs.gif"></td></tr>
    </table>
    <a href="day?offset=${offset + 1}">次の日</a><a href="day?offset=${offset + 7}">次の週</a>`;
}

async function scrape(t: TestContext, fails: (search: number, offset: number) => boolean) {
  // CI の unit テストの job には Playwright のブラウザが無いので、runner にある Chrome を使う。
  const browser = await chromium.launch({ channel: "chrome" }).catch((e: unknown) => {
    if (process.env.CI) throw e;
    return null;
  });
  if (!browser) return null;
  t.after(() => browser.close());

  const context = await browser.newContext();
  context.setDefaultTimeout(2_000);
  let searches = 0;
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    let body = MENU;
    if (url.pathname.endsWith("/index.jsp")) {
      searches++;
    } else if (url.pathname.endsWith("/day")) {
      const offset = Number(url.searchParams.get("offset"));
      body = fails(searches, offset) ? ERROR_PAGE : dayHtml(offset);
    } else {
      return route.abort();
    }
    return route.fulfill({ contentType: "text/html; charset=utf-8", body });
  });
  // page.route の continue() は context.route に回らず、実サイトへ出ていく。
  const newPage = context.newPage.bind(context);
  context.newPage = async (): Promise<Page> => {
    const page = await newPage();
    page.route = (async () => {}) as unknown as typeof page.route;
    return page;
  };

  const page = await scraper.prepare(await context.newPage(), target);
  const extracted = await scraper.extract(page, target, PAGES);
  const output = await scraper.transform(extracted, target);
  return { dates: output.map((o) => o.date), searches, events: drainPaginationEvents() };
}

function datesUntil(lastOffset: number): string[] {
  return Array.from({ length: lastOffset }, (_, i) => isoDate(i + 1));
}

describe("葛飾区のページ送り", () => {
  beforeEach(() => {
    resetPaginationEvents();
    mock.method(console, "warn", () => {});
  });
  afterEach(() => mock.restoreAll());

  test("エラーページが無ければ検索し直さない", async (t) => {
    const result = await scrape(t, () => false);
    if (!result) return t.skip("Chrome が無い");
    assert.deepEqual(result, { dates: datesUntil(PAGES), searches: 1, events: [] });
  });

  test("検索し直しに 4 回続けて失敗しても、5 回目で続きの日を重複も欠落もなく取る", async (t) => {
    const result = await scrape(t, (search, offset) => search <= 5 && offset === FAILED_DAY);
    if (!result) return t.skip("Chrome が無い");
    assert.deepEqual(result, { dates: datesUntil(PAGES), searches: 1 + 5, events: [] });
  });

  test("検索し直しに 5 回続けて失敗したら、それまでの日を残して打ち切りを記録する", async (t) => {
    const result = await scrape(t, (_search, offset) => offset === FAILED_DAY);
    if (!result) return t.skip("Chrome が無い");
    assert.deepEqual(result, {
      dates: datesUntil(FAILED_DAY - 1),
      searches: 1 + 5,
      events: [
        {
          label: target.facilityName,
          page: FAILED_DAY,
          phase: "extract",
          message: `${target.facilityName}: お探しのページを表示できません（続けて 5 回検索し直した）`,
        },
      ],
    });
  });
});
