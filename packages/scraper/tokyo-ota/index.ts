import type { Page } from "@playwright/test";
import { addDays, format, parseISO } from "date-fns";

import { toISODateString } from "../common/dateUtils.ts";
import { defineScraper } from "../common/defineScraper.ts";
import { MaintenanceWindowError, TargetNotFoundError } from "../common/errors.ts";
import { pagesForHorizon } from "../common/horizon.ts";
import { collectPaginated } from "../common/paginate.ts";
import { getCellValue } from "../common/playwrightUtils.ts";
import { type RawSlot, rawSlotsToOutput } from "../common/reservation.ts";
import type { Division, Status } from "../common/types.ts";

const BASE_URL = "https://www.yoyaku.city.ota.tokyo.jp/eshisetsu/menu/Welcome.cgi";

export const DIVISION_MAP: Record<string, Division> = {
  "": "RESERVATION_DIVISION_INVALID",
  "09:00 - 12:00": "RESERVATION_DIVISION_MORNING",
  "13:00 - 17:00": "RESERVATION_DIVISION_AFTERNOON",
  "18:00 - 22:00": "RESERVATION_DIVISION_EVENING",
  "09:30 - 11:30": "RESERVATION_DIVISION_MORNING",
  "12:00 - 14:00": "RESERVATION_DIVISION_AFTERNOON_ONE",
  "14:30 - 16:30": "RESERVATION_DIVISION_AFTERNOON_TWO",
  "17:00 - 19:00": "RESERVATION_DIVISION_EVENING_ONE",
  "19:30 - 21:30": "RESERVATION_DIVISION_EVENING_TWO",
};

export const STATUS_MAP: Record<string, Status> = {
  "": "RESERVATION_STATUS_INVALID",
  "../img/std/common/icn_scche_ok.png": "RESERVATION_STATUS_VACANT",
  "../img/std/common/icn_scche_noset.png": "RESERVATION_STATUS_STATUS_1",
  "../img/std/common/icn_scche_out.png": "RESERVATION_STATUS_STATUS_2",
  "../img/std/common/icn_scche_rest.png": "RESERVATION_STATUS_STATUS_3",
  "../img/std/common/icn_scche_hoshu.png": "RESERVATION_STATUS_STATUS_4",
  "../img/std/common/icn_scche_uten.png": "RESERVATION_STATUS_STATUS_5",
  "../img/std/common/icn_scche_haifun.png": "RESERVATION_STATUS_STATUS_7",
};

interface OtaTarget {
  facilityName: string;
  roomName: string;
  category: string;
  buildingName: string;
  siteRoomName?: string;
  monthsAhead?: number;
}

const DEFAULT_MONTHS_AHEAD = 5;
const LARGE_HALL_MONTHS_AHEAD = 13;
const HALL_MONTHS_AHEAD = 7;

const targets: OtaTarget[] = [
  {
    facilityName: "池上文化センター",
    roomName: "第一集会室",
    category: "集会室・会議室",
    buildingName: "池上文化センター",
  },
  {
    facilityName: "糀谷文化センター",
    roomName: "第一集会室",
    category: "集会室・会議室",
    buildingName: "糀谷文化センター",
  },
  {
    facilityName: "萩中文化センター",
    roomName: "第二集会室",
    category: "集会室・会議室",
    buildingName: "萩中文化センター",
  },
  {
    facilityName: "嶺町文化センター",
    roomName: "第一集会室",
    category: "集会室・会議室",
    buildingName: "嶺町文化センター",
  },
  {
    facilityName: "嶺町文化センター",
    roomName: "第二集会室",
    category: "集会室・会議室",
    buildingName: "嶺町文化センター",
  },
  {
    facilityName: "雪谷文化センター",
    roomName: "第一集会室",
    category: "集会室・会議室",
    buildingName: "雪谷文化センター",
  },
  {
    facilityName: "雪谷文化センター",
    roomName: "第二集会室",
    category: "集会室・会議室",
    buildingName: "雪谷文化センター",
  },
  {
    facilityName: "大田区民ホール・アプリコ",
    roomName: "Aスタジオ",
    siteRoomName: "Ａスタジオ",
    category: "音楽室",
    buildingName: "大田区民ホール・アプリコ",
  },
  {
    facilityName: "大田区民ホール・アプリコ",
    roomName: "Bスタジオ",
    siteRoomName: "Ｂスタジオ",
    category: "音楽室",
    buildingName: "大田区民ホール・アプリコ",
  },
  {
    facilityName: "大田文化の森",
    roomName: "第一音楽スタジオ",
    category: "音楽室",
    buildingName: "大田文化の森",
  },
  {
    facilityName: "大田文化の森",
    roomName: "第二音楽スタジオ",
    category: "音楽室",
    buildingName: "大田文化の森",
  },
  {
    facilityName: "大田文化の森",
    roomName: "第三音楽スタジオ",
    category: "音楽室",
    buildingName: "大田文化の森",
  },
  {
    facilityName: "大田区民プラザ",
    roomName: "第一音楽スタジオ",
    category: "スタジオ",
    buildingName: "大田区民プラザ",
  },
  {
    facilityName: "大田区民プラザ",
    roomName: "第二音楽スタジオ",
    category: "スタジオ",
    buildingName: "大田区民プラザ",
  },
  {
    facilityName: "大田区民プラザ",
    roomName: "リハーサル室",
    category: "リハーサル室",
    buildingName: "大田区民プラザ",
  },
  {
    facilityName: "大田区民ホール・アプリコ",
    roomName: "大ホール",
    category: "ホール",
    monthsAhead: LARGE_HALL_MONTHS_AHEAD,
    buildingName: "大田区民ホール・アプリコ",
  },
  {
    facilityName: "大田区民ホール・アプリコ",
    roomName: "小ホール",
    category: "ホール",
    monthsAhead: HALL_MONTHS_AHEAD,
    buildingName: "大田区民ホール・アプリコ",
  },
  {
    facilityName: "大田区民プラザ",
    roomName: "大ホール",
    category: "ホール",
    monthsAhead: LARGE_HALL_MONTHS_AHEAD,
    buildingName: "大田区民プラザ",
  },
  {
    facilityName: "大田区民プラザ",
    roomName: "小ホール（集会使用）",
    category: "ホール",
    monthsAhead: HALL_MONTHS_AHEAD,
    buildingName: "大田区民プラザ",
  },
  {
    facilityName: "大田文化の森",
    roomName: "ホール",
    category: "ホール",
    monthsAhead: HALL_MONTHS_AHEAD,
    buildingName: "大田文化の森",
  },
  {
    facilityName: "新蒲田区民活動施設",
    roomName: "多目的室（大）",
    category: "ホール",
    buildingName: "新蒲田区民活動施設",
  },
  {
    facilityName: "田園調布せせらぎ館",
    roomName: "第一多目的室A",
    siteRoomName: "第一多目的室Ａ",
    category: "多目的室",
    buildingName: "田園調布せせらぎ館",
  },
  {
    facilityName: "田園調布せせらぎ館",
    roomName: "第一多目的室B",
    siteRoomName: "第一多目的室Ｂ",
    category: "多目的室",
    buildingName: "田園調布せせらぎ館",
  },
  {
    facilityName: "田園調布せせらぎ館",
    roomName: "第二多目的室",
    category: "多目的室",
    buildingName: "田園調布せせらぎ館",
  },
  {
    facilityName: "雪谷文化センター",
    roomName: "和室",
    category: "和室",
    buildingName: "雪谷文化センター",
  },
];

type OtaDay = { date: string; header: string[]; statuses: string[] };

async function extractWeek(page: Page): Promise<OtaDay[]> {
  // 大ホールを選ぶと「大ホール（舞台のみ）」のカレンダーが後ろに続く。本番前のリハーサル枠なので取らない
  const table = page.locator("table.box_calendar").first();
  await table.waitFor();

  // #optYear は週の初日の年なので、年をまたぐ週は 1 月に入った日から繰り上げる
  let year = Number(await page.locator("#optYear").inputValue());
  let prevMonth = 0;

  const dateThs = await table.locator("tr.date th").all();
  const dates: string[] = [];
  for (const dateTh of dateThs.slice(1)) {
    const dayText = await dateTh.locator("p.day").innerText();
    const month = Number(dayText.match(/(\d+)月/)?.[1] ?? 0);
    if (month < prevMonth) year += 1;
    prevMonth = month;
    dates.push(`${year}年${dayText}`);
  }

  const dataRows = await table.locator("tr:not(.date)").all();
  const headers: string[] = [];
  const statusesByDay: string[][] = dates.map(() => []);

  for (const row of dataRows) {
    const th = await row.locator("th").innerText();
    headers.push(th.trim());
    const tds = await row.locator("td").all();
    for (const [dayIdx, td] of tds.entries()) {
      const value = await getCellValue(td);
      statusesByDay[dayIdx]?.push(value.trim());
    }
  }

  return dates.map((date, dayIdx) => ({
    date,
    header: headers,
    statuses: statusesByDay[dayIdx] ?? [],
  }));
}

async function isClosedPage(page: Page): Promise<boolean> {
  if (!(await page.getByText("システム休止").first().isVisible())) return false;
  // 文言だけで決めない。営業中の画面に載った休止のお知らせでも、構造変化を見逃してしまう
  const searchControls = page
    .getByRole("link", { name: "ログインせずに空き状況を検索" })
    .or(page.getByText("カテゴリで検索"))
    .or(page.getByRole("button", { name: "選択した条件で次へ" }))
    .or(page.locator('input[type="checkbox"], table.box_calendar'));
  return (await searchControls.count()) === 0;
}

async function searchRoom(page: Page, target: OtaTarget): Promise<void> {
  try {
    await runSearch(page, target);
  } catch (e) {
    // トップだけを見ても足りない。年末年始は、トップが開いても検索の途中から休止画面になる
    if (!(await isClosedPage(page).catch(() => false))) throw e;
    const body = (await page.locator("body").innerText()).replace(/\s+/g, " ").trim();
    throw new MaintenanceWindowError(`サイトが休止中: ${body.slice(0, 120)}`, { cause: e });
  }
}

async function runSearch(page: Page, target: OtaTarget): Promise<void> {
  await page.goto(BASE_URL);
  await page.getByRole("link", { name: "ログインせずに空き状況を検索" }).click();
  await page.getByText("カテゴリで検索").click();
  await page.getByText(target.category, { exact: true }).click();
  await page.getByRole("button", { name: "選択した条件で次へ" }).click();
  await page.waitForLoadState("networkidle");

  const siteRoomName = target.siteRoomName ?? target.roomName;
  const rows = page.locator("tr");
  const count = await rows.count();
  let found = false;
  for (let i = 0; i < count; i++) {
    const text = await rows.nth(i).textContent();
    if (text && text.includes(target.buildingName) && text.includes(siteRoomName)) {
      await rows.nth(i).locator('input[type="checkbox"]').click();
      found = true;
      break;
    }
  }
  if (!found) {
    throw new TargetNotFoundError(
      `Room not found: ${target.buildingName} ${siteRoomName} in category ${target.category}`
    );
  }

  await page.getByRole("button", { name: "選択した施設で検索" }).click();
  await page.waitForLoadState("networkidle");
  await page.locator("table.box_calendar").first().waitFor();
}

async function clickNextWeek(page: Page): Promise<boolean> {
  // 分割区画（「第一集会室Ａ」など）のカレンダーにも同じ OffsetNext のリンクが付く
  const nextLink = page.locator("a").filter({ hasText: "次の7日分" }).first();
  if ((await nextLink.count()) === 0) return false;
  await nextLink.click();
  await page.waitForLoadState("networkidle");
  return true;
}

const MAX_RECOVERIES = 3;

async function recoverWeekAfter(page: Page, target: OtaTarget, lastWeek: OtaDay[]): Promise<void> {
  const body = (await page.locator("body").innerText()).replace(/\s+/g, " ").trim();
  const broken = `calendar missing in response: "${body.slice(0, 80)}"`;
  const firstDate = toISODateString(lastWeek[0]?.date ?? "");
  const lastDate = toISODateString(lastWeek.at(-1)?.date ?? "");
  const nextDate = format(addDays(parseISO(lastDate), 1), "yyyy-MM-dd");
  console.warn(`${broken}, searching again from ${nextDate}.`);

  // 再読込では戻らない。サーバーがセッションを失っていると、何度読んでも「セッションタイムアウト」が返る
  await searchRoom(page, target).catch((e: unknown) => {
    throw new Error(`${broken}, search again failed: ${String(e)}`, { cause: e });
  });

  // 続きの日付は直接指定しない。公開期間の外だと無視されて検索直後の最初の週が残り、終端と区別できない
  await page.locator("#startDate").fill(firstDate);
  await page.getByRole("button", { name: "選択した条件で表示" }).click();
  await page.waitForLoadState("networkidle");
  const restored = toISODateString((await extractWeek(page))[0]?.date ?? "");
  if (restored !== firstDate) {
    throw new Error(`${broken}, expected week of ${firstDate} but got ${restored}`);
  }

  await clickNextWeek(page);
  const shown = toISODateString((await extractWeek(page))[0]?.date ?? "");
  if (shown !== nextDate && shown !== firstDate) {
    throw new Error(`${broken}, expected week of ${nextDate} but got ${shown}`);
  }
}

export const scraper = defineScraper({
  municipality: "tokyo-ota",
  targets,
  horizon: (t) =>
    pagesForHorizon({
      startOffsetDays: 1,
      monthsAhead: t.monthsAhead ?? DEFAULT_MONTHS_AHEAD,
      unit: "day",
    }),
  facility: (t) => t.facilityName,
  title: (t) => `${t.facilityName} ${t.roomName}`,
  context: (t) => ({ roomName: t.roomName, category: t.category, buildingName: t.buildingName }),
  outputs: (data, t) => [
    { fileName: `${t.facilityName}-${t.roomName}`, facilityName: t.facilityName, data },
  ],

  async prepare(page, target) {
    await searchRoom(page, target);
    return page;
  },

  async extract(page, target, pageCount) {
    // 「次の7日分」が末尾で同じ週を再表示するため、先頭日付の重複で終端を検知する
    let lastWeek: OtaDay[] = [];
    let recoveries = 0;
    return collectPaginated({
      maxPages: pageCount,
      label: `${target.facilityName} ${target.roomName}`,
      extractPage: async () => {
        const days = await extractWeek(page);
        const firstDate = days[0]?.date ?? "";
        if (firstDate !== "" && firstDate === lastWeek[0]?.date) return null;
        lastWeek = days;
        return days;
      },
      isDone: (collected) => collected.length >= pageCount,
      goNext: async () => {
        if (!(await clickNextWeek(page))) return false;
        if ((await page.locator("table.box_calendar").count()) === 0) {
          if (recoveries >= MAX_RECOVERIES) {
            throw new Error(`calendar missing in response（${recoveries} 回検索し直した）`);
          }
          recoveries++;
          await recoverWeekAfter(page, target, lastWeek);
        }
        return true;
      },
    });
  },

  transform(extracted, target) {
    const slots: RawSlot[] = extracted.flatMap(({ date, header, statuses }) =>
      statuses.map((status, index) => ({
        roomName: target.roomName,
        date: toISODateString(date),
        division: header[index] ?? "",
        status,
      }))
    );
    return rawSlotsToOutput(slots, DIVISION_MAP, STATUS_MAP);
  },
});
