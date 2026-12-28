import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

import { chromium } from "@playwright/test";
import { addDays, format, parse, parseISO } from "date-fns";

import { drainPaginationEvents, resetPaginationEvents } from "../common/paginate.ts";
import type { RawSlot } from "../common/reservation.ts";
import {
  keepDatesCoveredByAllDivisions,
  normalizeSlotHeader,
  slotPagesToRawSlots,
  tableDates,
  toSlotTable,
  webrGrandHooks,
} from "./webrGrand.ts";

const DIVISIONS = ["午前", "午後", "夜間"];

function table(division: string, startDay: number, days: number) {
  const dateCells = Array.from({ length: days }, (_, i) => `${startDay + i}\n土`);
  return { division, header: ["2026年10月", "定員", ...dateCells], rows: [] };
}

function slots(division: string, dates: string[]): RawSlot[] {
  return dates.map((date) => ({ roomName: "スタジオＡ", date, division, status: "○" }));
}

test("全区分のパスが同じ日付まで取れていれば、そのまま返す", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const input = DIVISIONS.flatMap((d) => slots(d, ["2026-10-17", "2026-10-18"]));
  const output = keepDatesCoveredByAllDivisions(
    input,
    DIVISIONS.map((d) => table(d, 17, 2)),
    DIVISIONS
  );
  assert.deepEqual(output, input);
  assert.equal(warn.mock.callCount(), 0);
});

test("1 区分だけ途中で切れたら、切れた先の日付は全区分ぶん落とす", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const output = keepDatesCoveredByAllDivisions(
    [
      ...slots("午前", ["2026-10-17", "2026-10-18", "2026-10-19"]),
      ...slots("午後", ["2026-10-17", "2026-10-18", "2026-10-19"]),
      ...slots("夜間", ["2026-10-17"]),
    ],
    [table("午前", 17, 3), table("午後", 17, 3), table("夜間", 17, 1)],
    DIVISIONS
  );
  assert.deepEqual([...new Set(output.map((s) => s.date))], ["2026-10-17"]);
  assert.equal(output.length, 3);
  assert.equal(warn.mock.callCount(), 1);
  assert.match(String(warn.mock.calls[0]?.arguments[0]), /夜間=1/);
});

test("部屋行が 0 件のパスでも、見出しの日付が揃っていれば落とさない", (t) => {
  t.mock.method(console, "warn", () => {});
  const output = keepDatesCoveredByAllDivisions(
    [...slots("午前", ["2026-10-17"]), ...slots("午後", ["2026-10-17"])],
    DIVISIONS.map((d) => table(d, 17, 1)),
    DIVISIONS
  );
  assert.equal(output.length, 2);
});

test("1 区分のパスが 1 ページも取れなければ、何も返さない（D1 の前回値を残す）", (t) => {
  t.mock.method(console, "warn", () => {});
  const output = keepDatesCoveredByAllDivisions(
    [...slots("午前", ["2026-10-17"]), ...slots("午後", ["2026-10-17"])],
    [table("午前", 17, 1), table("午後", 17, 1)],
    DIVISIONS
  );
  assert.deepEqual(output, []);
});

const hooks = webrGrandHooks({
  baseUrl: "https://example.test/",
  categoryMap: {},
  divisionMap: {
    "": "RESERVATION_DIVISION_INVALID",
    午前: "RESERVATION_DIVISION_MORNING",
    午後: "RESERVATION_DIVISION_AFTERNOON",
    夜間: "RESERVATION_DIVISION_EVENING",
  },
  statusMap: { "": "RESERVATION_STATUS_INVALID", "○": "RESERVATION_STATUS_VACANT" },
});

function roomTables() {
  return DIVISIONS.map((division) => ({
    division,
    header: ["2026年10月", "定員", "17\n土"],
    rows: [
      ["音楽室 定員30", "30", "○"],
      ["和室 定員20", "20", "○"],
    ],
  }));
}

test("rooms を指定すると、その部屋の行だけを返す", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const output = hooks.transform(roomTables(), { facilityName: "館", rooms: ["音楽室"] });
  assert.deepEqual(
    output.map((o) => o.room_name),
    ["音楽室"]
  );
  assert.equal(warn.mock.callCount(), 0);
});

test("rooms を指定しなければ、全部屋の行を返す", () => {
  const output = hooks.transform(roomTables(), { facilityName: "館" });
  assert.deepEqual(output.map((o) => o.room_name).sort(), ["和室", "音楽室"]);
});

test("期待する部屋は target の rooms で、rooms が無い施設は部屋を問わない", () => {
  assert.deepEqual(hooks.expectedRooms({ facilityName: "館", rooms: ["音楽室", "練習室"] }), [
    "音楽室",
    "練習室",
  ]);
  assert.deepEqual(hooks.expectedRooms({ facilityName: "館" }), []);
});

test("表の応答が遅れて始まり途中で止まっても、どの期間も残りの部屋の行まで取る", async (t) => {
  // CI の unit テストの job には Playwright のブラウザが無いので、runner にある Chrome を使う。
  const browser = await chromium.launch({ channel: "chrome", slowMo: 100 }).catch((e: unknown) => {
    if (process.env.CI) throw e;
    return null;
  });
  if (!browser) return t.skip("Chrome が無い");
  t.after(() => browser.close());

  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += String(chunk);
    const target = new URLSearchParams(body).get("target");
    if (target) await sleep(300);
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.write(`<form method="post"><input type="hidden" name="target"></form>
      <script>
        function __doPostBack(target) {
          document.forms[0].target.value = target;
          document.forms[0].submit();
        }
      </script>
      <input type="text" aria-label="表示開始日">
      <label><input type="radio">午前</label>
      <input type="button" value="表示" onclick="__doPostBack('hyouji','')">`);
    if (!target) return res.end();
    res.write(`<a href="javascript:__doPostBack('period','next')">次</a>
      <table><tr><th>2026年10月</th><th>${target === "period" ? 18 : 17}</th></tr>
      <tr><td>音楽室</td><td>○</td></tr>`);
    await sleep(700);
    return res.end("<tr><td>和室</td><td>○</td></tr></table>");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());

  const page = await browser.newPage();
  page.setDefaultTimeout(10_000);
  await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
  const { extract } = webrGrandHooks({
    baseUrl: "https://example.test/",
    categoryMap: {},
    divisionMap: { 午前: "RESERVATION_DIVISION_MORNING" },
    statusMap: {},
  });
  const tables = await extract(page, { facilityName: "館" }, 2);
  assert.deepEqual(
    tables.map(({ header, rows }) => [header[1], ...rows.map(([room]) => room)]),
    [
      ["17", "音楽室", "和室"],
      ["18", "音楽室", "和室"],
    ]
  );
});

test("1 区分の中で移動と検索し直しが何度も止まっても、重複も欠落もなく全期間を取る", async (t) => {
  t.mock.method(console, "warn", () => {});
  resetPaginationEvents();
  const browser = await chromium.launch({ channel: "chrome" }).catch((e: unknown) => {
    if (process.env.CI) throw e;
    return null;
  });
  if (!browser) return t.skip("Chrome が無い");
  t.after(() => browser.close());

  const replies = {
    period: ["止まる", "止まる", "返る"],
    hyouji: ["返る", "止まる", "返る", "止まる", "止まる", "返る"],
  };
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += String(chunk);
    const form = new URLSearchParams(body);
    const target = form.get("target");
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    const stalled =
      (target === "period" || target === "hyouji") && replies[target].shift() === "止まる";
    if (stalled) return res.end();
    const first =
      target === "period"
        ? addDays(parseISO(form.get("shown") ?? ""), 14)
        : parse(form.get("from") || "2026/1/1", "yyyy/M/d", new Date());
    const days = Array.from({ length: 14 }, (_, i) => `<th>${format(addDays(first, i), "d")}</th>`);
    return res.end(`<form method="post">
        <input type="hidden" name="target">
        <input type="hidden" name="shown" value="${format(first, "yyyy-MM-dd")}">
        <input type="text" name="from" aria-label="表示開始日">
      </form>
      <script>
        function __doPostBack(target) {
          document.forms[0].target.value = target;
          document.forms[0].submit();
        }
      </script>
      <input type="button" value="集会施設">
      <label><input type="radio">午前</label>
      <input type="button" value="表示" onclick="__doPostBack('hyouji','')">
      <a href="javascript:__doPostBack('period','next')">次</a>
      <table><tr><th>${format(first, "yyyy年M月")}</th>${days.join("")}</tr>
      <tr><td><label>館</label></td></tr></table>
      <a href="#">次へ進む</a>`);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());

  const page = await browser.newPage();
  page.setDefaultTimeout(1_000);
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  await page.goto(baseUrl);
  const { extract } = webrGrandHooks({
    baseUrl,
    categoryMap: { 館: "集会施設" },
    divisionMap: { 午前: "RESERVATION_DIVISION_MORNING" },
    statusMap: {},
  });
  const start = new Date();
  const tables = await extract(page, { facilityName: "館" }, 4);
  assert.deepEqual(drainPaginationEvents(), []);
  assert.deepEqual(
    tables.flatMap(tableDates),
    Array.from({ length: 14 * 4 }, (_, i) => format(addDays(start, i), "yyyy-MM-dd"))
  );
  assert.deepEqual(replies, { period: [], hyouji: [] });
});

test("定員列が無い見出しでも、日付セルの位置を見出しから取る", () => {
  const output = hooks.transform(
    DIVISIONS.map((division) => ({
      division,
      header: ["2026年11月", "8\n日", "9\n月"],
      rows: [["音楽室 （定員25）", "－", "○"]],
    })),
    { facilityName: "館" }
  );
  assert.deepEqual(
    output.map((o) => [o.date, o.reservation.RESERVATION_DIVISION_MORNING]),
    [
      ["2026-11-08", "RESERVATION_STATUS_INVALID"],
      ["2026-11-09", "RESERVATION_STATUS_VACANT"],
    ]
  );
});

const SLOTS = ["9:00～12:00", "12:30～14:30", "20:00～22:00"];

function slotPage(dayCells: string[], details: { date: string; cells: string[] }[]) {
  return {
    days: [
      {
        division: "全日",
        header: ["2026年11月", ...dayCells.map((_, i) => `${22 + i}\n日`)],
        rows: [["音楽室 （定員25）", ...dayCells]],
      },
    ],
    slots: details.map(({ date, cells }) => ({
      date,
      header: SLOTS,
      rows: [["音楽室", ...cells]],
    })),
  };
}

test("△ の日は時間帯別の画面の値をコマごとに使う", () => {
  const { slots: result } = slotPagesToRawSlots(
    [slotPage(["△"], [{ date: "2026-11-22", cells: ["×", "○", "×"] }])],
    ["音楽室"]
  );
  assert.deepEqual(
    result.map((s) => [s.date, s.division, s.status]),
    [
      ["2026-11-22", "9:00～12:00", "×"],
      ["2026-11-22", "12:30～14:30", "○"],
      ["2026-11-22", "20:00～22:00", "×"],
    ]
  );
});

test("○・×・休館の日は、時間帯別の画面で知った部屋のコマ全部に展開する", () => {
  const { slots: result, dropped } = slotPagesToRawSlots(
    [slotPage(["△", "○", "休館"], [{ date: "2026-11-22", cells: ["×", "○", "×"] }])],
    ["音楽室"]
  );
  assert.deepEqual(dropped, []);
  assert.deepEqual(
    result.filter((s) => s.date !== "2026-11-22").map((s) => [s.date, s.status]),
    [
      ["2026-11-23", "○"],
      ["2026-11-23", "○"],
      ["2026-11-23", "○"],
      ["2026-11-24", "休館"],
      ["2026-11-24", "休館"],
      ["2026-11-24", "休館"],
    ]
  );
});

test("詳細の取れなかった △ の日と、コマ構成の分からない部屋の日は落とす", () => {
  const { slots: result, dropped } = slotPagesToRawSlots([slotPage(["△", "○"], [])], ["音楽室"]);
  assert.deepEqual(result, []);
  assert.deepEqual(dropped, ["音楽室 2026-11-22", "音楽室 2026-11-23"]);
});

test("rooms に無い部屋の行は使わない", () => {
  const { slots: result } = slotPagesToRawSlots(
    [slotPage(["○"], [{ date: "2026-11-22", cells: ["○", "○", "○"] }])],
    ["第１音楽室"]
  );
  assert.deepEqual(result, []);
});

test("時間帯の見出しは空白を詰め、波ダッシュを全角チルダにそろえる", () => {
  assert.equal(normalizeSlotHeader("9:00 〜\n12:00"), "9:00～12:00");
});

test("時間帯別の表に定員列があれば、見出しと各行から除く", () => {
  assert.deepEqual(
    toSlotTable([
      ["2026年12月18日(金)", "定員", "午前", "午後１", "午後２", "夜間"],
      ["Ｂ１０２（レクホール）", "21人", "○", "×", "○", "×"],
    ]),
    {
      date: "2026-12-18",
      header: ["午前", "午後１", "午後２", "夜間"],
      rows: [["Ｂ１０２（レクホール）", "○", "×", "○", "×"]],
    }
  );
});

test("日付の無い表は時間帯別の表として扱わない", () => {
  assert.equal(toSlotTable([["2026年12月", "定員", "18/金"]]), null);
});
