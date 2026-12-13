import type { Page } from "@playwright/test";
import { addDays, endOfMonth, format } from "date-fns";

import { toISODateString } from "../common/dateUtils.ts";
import { defineScraper } from "../common/defineScraper.ts";
import { type HorizonSpec, horizonEndDate, pagesForHorizon } from "../common/horizon.ts";
import { collectPaginated } from "../common/paginate.ts";
import { getCellValue } from "../common/playwrightUtils.ts";
import { type RawSlot, rawSlotsToOutput } from "../common/reservation.ts";
import type { Division, Status } from "../common/types.ts";

export const DIVISION_MAP: Record<string, Division> = {
  "": "RESERVATION_DIVISION_INVALID",
  午前: "RESERVATION_DIVISION_MORNING",
  午後: "RESERVATION_DIVISION_AFTERNOON",
  夜間: "RESERVATION_DIVISION_EVENING",
  "①": "RESERVATION_DIVISION_MORNING_ONE",
  "②": "RESERVATION_DIVISION_MORNING_TWO",
  "③": "RESERVATION_DIVISION_AFTERNOON_ONE",
  "④": "RESERVATION_DIVISION_AFTERNOON_TWO",
  "⑤": "RESERVATION_DIVISION_EVENING_ONE",
  "⑥": "RESERVATION_DIVISION_EVENING_TWO",
};

export const STATUS_MAP: Record<string, Status> = {
  "": "RESERVATION_STATUS_INVALID",
  "image/lw_emptybs.gif": "RESERVATION_STATUS_VACANT",
  "image/lw_finishs.gif": "RESERVATION_STATUS_STATUS_1",
  "image/lw_closes.gif": "RESERVATION_STATUS_STATUS_2",
  "image/lw_keeps.gif": "RESERVATION_STATUS_STATUS_3",
  "image/lw_kikangais.gif": "RESERVATION_STATUS_STATUS_4",
  "image/lw_sound.gif": "RESERVATION_STATUS_STATUS_5",
};

const FACILITY_NAMES = [
  "江東区文化センター",
  "東大島文化センター",
  "豊洲文化センター",
  "砂町文化センター",
  "森下文化センター",
  "古石場文化センター",
  "亀戸文化センター",
  "総合区民センター",
  "江東公会堂（ティアラこうとう）",
  "深川江戸資料館",
];

// ホールは利用目的「音楽講習」の検索結果に出ないので、部屋を指定した 1 週間表示で別に取る
const HALLS = [
  { facilityName: "江東区文化センター", roomName: "ホール" },
  { facilityName: "豊洲文化センター", roomName: "ホール" },
  { facilityName: "江東公会堂（ティアラこうとう）", roomName: "大ホール" },
];

const HALL_HORIZON: HorizonSpec = { startOffsetDays: 0, monthsAhead: 13, unit: "week" };

interface RoomsTarget {
  kind: "rooms";
  facilityName: string;
  startDate: Date;
  monthDiff: number;
  days: number;
  rangeCount: number;
}

interface HallTarget {
  kind: "hall";
  facilityName: string;
  roomName: string;
}

type KoutouTarget = RoomsTarget | HallTarget;

function buildTargets(): KoutouTarget[] {
  const ranges: { startDate: Date; days: number }[] = [];
  let cursor = new Date();
  for (let i = 0; i < 5; i++) {
    const end = endOfMonth(cursor);
    ranges.push({ startDate: cursor, days: end.getDate() - cursor.getDate() + 1 });
    cursor = addDays(end, 1);
  }
  const rooms = FACILITY_NAMES.flatMap((facilityName) =>
    ranges.map((range, monthDiff): RoomsTarget => ({
      kind: "rooms",
      facilityName,
      startDate: range.startDate,
      monthDiff,
      days: range.days,
      rangeCount: ranges.length,
    }))
  );
  const halls = HALLS.map((hall): HallTarget => ({ kind: "hall", ...hall }));
  return [...rooms, ...halls];
}

type KoutouGroup = { header: string[]; rows: string[][] };

// 1 週間表示の見出しは先頭日の年だけを持つ（例: "2027 年", "12/29(水)", …, "01/04(火)"）
function weekDates(header: string[]): string[] {
  let year = Number(header[0]?.match(/\d{4}/)?.[0]);
  let previousMonth = 0;
  return header.slice(1).map((label) => {
    const [, month, day] = label.match(/(\d{1,2})\/(\d{1,2})/) ?? [];
    if (Number.isNaN(year) || month === undefined || day === undefined) {
      throw new Error(`日付を解釈できません: "${header[0]}" "${label}"`);
    }
    if (Number(month) < previousMonth) year++;
    previousMonth = Number(month);
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  });
}

async function extractGroups(page: Page): Promise<KoutouGroup[]> {
  const table = page.locator('//*[@id="disp"]/center/table[3]/tbody[2]/tr[3]/td[2]/center/table');
  await table.waitFor();
  const allLines = await Promise.all(
    (await table.locator("tr").all()).map(async (line) => await line.locator("td").all())
  );
  // 部屋タイプごとに時間区分の列数が異なるため、列数でグルーピングする
  const lineGroups = Object.values(Object.groupBy(allLines, (line) => line.length));

  const output: KoutouGroup[] = [];
  for (const lines of lineGroups) {
    if (!lines) continue;
    const header = await Promise.all((lines[0] || []).map((l) => l.innerText()));
    const rows: string[][] = [];
    for (const line of lines.slice(1)) {
      rows.push(await Promise.all(line.map((l) => getCellValue(l))));
    }
    output.push({ header, rows });
  }
  return output;
}

export const scraper = defineScraper({
  municipality: "tokyo-koutou",
  targets: buildTargets(),
  horizon: (t) => (t.kind === "hall" ? pagesForHorizon(HALL_HORIZON) : t.days),
  facility: (t) => t.facilityName,
  title: (t) =>
    t.kind === "hall"
      ? `${t.facilityName} ${t.roomName}`
      : `${t.facilityName} (${t.monthDiff + 1} / ${t.rangeCount})`,
  context: (t) =>
    t.kind === "hall"
      ? { roomName: t.roomName }
      : { dateRangeStart: format(t.startDate, "yyyyMM") },
  outputs: (data, t) => [
    {
      fileName:
        t.kind === "hall"
          ? `${t.facilityName}_${t.roomName}`
          : `${t.facilityName}_${format(t.startDate, "yyyyMM")}`,
      facilityName: t.facilityName,
      data,
    },
  ],
  expectedRooms: (t) => (t.kind === "hall" ? [t.roomName] : []),

  async prepare(page, target) {
    await page.goto("https://www.kcf.or.jp/yoyaku/shisetsu/");
    await page.getByText("利用規約に同意する").click();
    const searchPagePromise = page.waitForEvent("popup");
    await page.getByRole("button", { name: "施設を予約する・空き状況を見る" }).click();
    const searchPage = await searchPagePromise;
    await searchPage.getByRole("link", { name: "施設の空き状況" }).click();
    await searchPage.getByRole("link", { name: "複合検索条件" }).click();
    if (target.kind === "rooms") {
      await searchPage.getByRole("link", { name: "利用目的分類" }).click();
      await searchPage.getByRole("link", { name: "音楽講習" }).click();
      await searchPage.getByRole("link", { name: "年月日" }).click();
      if (target.monthDiff > 0) {
        for (let i = 0; i < target.monthDiff; i++) {
          await searchPage.getByRole("link", { name: "次月" }).click();
        }
        await searchPage
          .getByRole("link", { name: target.startDate.getDate().toString(), exact: true })
          .click();
      }
      await searchPage.getByRole("link", { name: "設定" }).click();
    }
    await searchPage.getByRole("link", { name: "館", exact: true }).click();
    await searchPage.getByRole("link", { name: target.facilityName }).click();
    if (target.kind === "hall") {
      await searchPage.getByRole("link", { name: "施設", exact: true }).click();
      await searchPage.getByRole("link", { name: new RegExp(`\\s${target.roomName}$`) }).click();
    }
    await searchPage.getByRole("link", { name: "検索を開始する" }).click();
    return searchPage;
  },

  async extract(page, target, pageCount) {
    const nextLabel = target.kind === "hall" ? "次の週" : "翌日";
    return collectPaginated({
      maxPages: pageCount,
      label: target.facilityName,
      extractPage: () => extractGroups(page),
      goNext: async () => {
        const nextLink = page.getByRole("link", { name: nextLabel });
        if ((await nextLink.count()) === 0) return false;
        await nextLink.click();
        return true;
      },
    });
  },

  transform(extracted, target) {
    if (target.kind === "hall") {
      // 週送りの最終ページは取得範囲の先の日（期間外）まで返す
      const lastDate = format(horizonEndDate(HALL_HORIZON), "yyyy-MM-dd");
      // header = [年, 日付…]、row = [時間区分, 日付ごとのステータス…]
      const slots: RawSlot[] = extracted.flatMap(({ header, rows }) => {
        const dates = weekDates(header);
        return rows.flatMap((row) =>
          row.slice(1).map((status, index) => ({
            roomName: target.roomName,
            date: dates[index] ?? "",
            division: row[0] ?? "",
            status,
          }))
        );
      });
      return rawSlotsToOutput(
        slots.filter((slot) => slot.date <= lastDate),
        DIVISION_MAP,
        STATUS_MAP
      );
    }
    // header[0] = 日付、header[1:] = 時間区分。row[0] = 部屋名、row[1:] = ステータス
    const slots: RawSlot[] = extracted.flatMap(({ header, rows }) => {
      const date = toISODateString(header[0] ?? "");
      const divisions = header.slice(1);
      return rows.flatMap((row) =>
        row.slice(1).map((status, index) => ({
          roomName: row[0] ?? "",
          date,
          division: divisions[index] ?? "",
          status,
        }))
      );
    });
    return rawSlotsToOutput(slots, DIVISION_MAP, STATUS_MAP);
  },
});
