import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";

import { chromium, type Page } from "@playwright/test";

import { scraper } from "../tokyo-ota/index.ts";
import { MaintenanceWindowError, TargetNotFoundError } from "./errors.ts";

const target = {
  facilityName: "池上文化センター",
  roomName: "第一集会室",
  category: "集会室・会議室",
  buildingName: "池上文化センター",
};

const NOTICE = "<p>システム休止のお知らせ：年末年始はご利用いただけません。</p>";
const TOP = `${NOTICE}<a href="/category">ログインせずに空き状況を検索</a>`;
const CATEGORY = `<p>カテゴリで検索</p><p>${target.category}</p>
  <form action="/rooms"><button>選択した条件で次へ</button></form>`;
const CALENDAR = `<table class="box_calendar"><tr><td>空き</td></tr></table>`;
const CLOSED = `<form name="system.sorry.Form"><header><h1>うぐいすネット施設予約システム</h1></header>
  <main><h2>システム休止</h2>
  <p class="txt_title">年末年始期間（１２月２９日 午前０時～１月４日 午前５時）のため、ご利用いただけません。<br></p>
  <button type="button">トップページへ</button></main></form>`;

function roomList(roomName: string): string {
  return `${NOTICE}<form action="/calendar"><table><tr>
    <td><input type="checkbox"></td><td>${target.buildingName}</td><td>${roomName}</td>
    </tr></table><button>選択した施設で検索</button></form>`;
}

const OPEN_SITE = {
  top: TOP,
  category: CATEGORY,
  rooms: roomList(target.roomName),
  calendar: CALENDAR,
};

async function openSite(t: TestContext, site: typeof OPEN_SITE): Promise<Page | null> {
  // CI の unit テストの job には Playwright のブラウザが無いので、runner にある Chrome を使う。
  const browser = await chromium.launch({ channel: "chrome" }).catch((e: unknown) => {
    if (process.env.CI) throw e;
    return null;
  });
  if (!browser) {
    t.skip("Chrome が無い");
    return null;
  }
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(1_000);
  await page.route("**/*", (route) => {
    const path = new URL(route.request().url()).pathname;
    const body =
      path === "/category"
        ? site.category
        : path === "/rooms"
          ? site.rooms
          : path === "/calendar"
            ? site.calendar
            : site.top;
    return route.fulfill({ contentType: "text/html; charset=utf-8", body });
  });
  return page;
}

describe("tokyo-ota の prepare", () => {
  for (const [name, closed] of [
    ["トップ", { top: CLOSED }],
    ["カテゴリの選択", { category: CLOSED }],
    ["施設の一覧", { rooms: CLOSED }],
    ["カレンダー", { calendar: CLOSED }],
  ] as const) {
    it(`${name}の代わりに休止画面が返ったら、メンテナンスとして止まる`, async (t) => {
      const page = await openSite(t, { ...OPEN_SITE, ...closed });
      if (!page) return;
      await assert.rejects(scraper.prepare(page, target), (e) => {
        assert.ok(e instanceof MaintenanceWindowError);
        assert.match(e.message, /システム休止 年末年始期間/);
        return true;
      });
    });
  }

  it("休止のお知らせが載っていても、検索できればカレンダーまで進む", async (t) => {
    const page = await openSite(t, OPEN_SITE);
    if (!page) return;
    assert.equal(await scraper.prepare(page, target), page);
  });

  it("休止のお知らせが載った一覧に部屋が無ければ、部屋が見つからないエラーのまま投げる", async (t) => {
    const page = await openSite(t, { ...OPEN_SITE, rooms: roomList("改称した集会室") });
    if (!page) return;
    await assert.rejects(scraper.prepare(page, target), TargetNotFoundError);
  });
});
