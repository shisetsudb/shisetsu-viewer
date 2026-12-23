import type { Page } from "@playwright/test";
import { format } from "date-fns";

import { defineScraper } from "../common/defineScraper.ts";
import { pagesForHorizon } from "../common/horizon.ts";
import { collectPaginated } from "../common/paginate.ts";
import { type RawSlot, rawSlotsToOutput } from "../common/reservation.ts";
import { resumeByDate } from "../common/resumeByDate.ts";
import type { Division, Status } from "../common/types.ts";

export const DIVISION_MAP: Record<string, Division> = {
  "": "RESERVATION_DIVISION_INVALID",
  午前: "RESERVATION_DIVISION_MORNING",
  午後: "RESERVATION_DIVISION_AFTERNOON",
  夜間: "RESERVATION_DIVISION_EVENING",
};

export const STATUS_MAP: Record<string, Status> = {
  "": "RESERVATION_STATUS_INVALID",
  空き: "RESERVATION_STATUS_VACANT",
  一部空き: "RESERVATION_STATUS_STATUS_1",
  空きなし: "RESERVATION_STATUS_STATUS_2",
  申込期間外: "RESERVATION_STATUS_STATUS_3",
  公開対象外: "RESERVATION_STATUS_STATUS_4",
  抽選: "RESERVATION_STATUS_STATUS_5",
  休館: "RESERVATION_STATUS_STATUS_6",
};

interface EdogawaTarget {
  facilityName: string;
  category: string;
  monthsAhead?: number;
}

// ホールは抽選月まで Web に空きが出る。同じ館のほかの部屋は 3 か月先から「申込期間外」になる
const DEFAULT_MONTHS_AHEAD = 5;

const targets: EdogawaTarget[] = [
  { facilityName: "松江コミュニティ会館", category: "地域施設・図書館" },
  { facilityName: "一之江コミュニティ会館", category: "地域施設・図書館" },
  { facilityName: "コミュニティプラザ一之江", category: "地域施設・図書館" },
  { facilityName: "松江区民プラザ", category: "地域施設・図書館" },
  { facilityName: "松島コミュニティ会館", category: "地域施設・図書館" },
  { facilityName: "グリーンパレス", category: "地域施設・図書館" },
  { facilityName: "文化スポーツプラザ", category: "地域施設・図書館" },
  { facilityName: "小松川区民館", category: "地域施設・図書館" },
  { facilityName: "小松川さくらホール", category: "地域施設・図書館", monthsAhead: 11 },
  { facilityName: "平井コミュニティ会館", category: "地域施設・図書館" },
  { facilityName: "中平井コミュニティ会館", category: "地域施設・図書館" },
  { facilityName: "葛西区民館", category: "地域施設・図書館" },
  { facilityName: "船堀コミュニティ会館", category: "地域施設・図書館" },
  { facilityName: "北葛西コミュニティ会館", category: "地域施設・図書館" },
  { facilityName: "二之江コミュニティ会館", category: "地域施設・図書館" },
  { facilityName: "南葛西会館", category: "地域施設・図書館" },
  { facilityName: "新田コミュニティ会館", category: "地域施設・図書館" },
  { facilityName: "清新町コミュニティ会館", category: "地域施設・図書館" },
  { facilityName: "臨海町コミュニティ会館", category: "地域施設・図書館" },
  { facilityName: "東葛西コミュニティ会館", category: "地域施設・図書館" },
  { facilityName: "長島桑川コミュニティ会館", category: "地域施設・図書館" },
  { facilityName: "新川さくら館", category: "地域施設・図書館" },
  { facilityName: "小岩区民館", category: "地域施設・図書館" },
  { facilityName: "小岩アーバンプラザ", category: "地域施設・図書館", monthsAhead: 11 },
  { facilityName: "西小岩コミュニティ会館", category: "地域施設・図書館" },
  { facilityName: "北小岩コミュニティ会館", category: "地域施設・図書館" },
  { facilityName: "南小岩コミュニティ会館", category: "地域施設・図書館" },
  { facilityName: "上一色コミュニティセンター", category: "地域施設・図書館" },
  { facilityName: "東部区民館", category: "地域施設・図書館" },
  { facilityName: "東部フレンドホール", category: "地域施設・図書館", monthsAhead: 11 },
  { facilityName: "瑞江コミュニティ会館", category: "地域施設・図書館" },
  { facilityName: "江戸川コミュニティ会館", category: "地域施設・図書館" },
  { facilityName: "鹿骨区民館", category: "地域施設・図書館" },
  { facilityName: "篠崎コミュニティ会館", category: "地域施設・図書館" },
  { facilityName: "篠崎コミュニティホール", category: "地域施設・図書館" },
  { facilityName: "篠崎文化プラザ", category: "地域施設・図書館" },
  { facilityName: "西葛西図書館", category: "地域施設・図書館" },
  { facilityName: "小岩図書館", category: "地域施設・図書館" },
  { facilityName: "総合文化センター", category: "大型文化施設" },
  { facilityName: "タワーホール船堀", category: "大型文化施設", monthsAhead: 12 },
];

const TIME_PERIOD_LABELS = ["午前", "午後", "夜間"];

const MAX_SEARCHES_AFTER_TRUNCATION = 3;

type EdogawaHeader = { year: string; dates: string[] };
type EdogawaPeriod = EdogawaHeader & {
  division: string;
  rows: { roomName: string; statuses: string[] }[];
};

// 年は表の左上にしか出ないので、期間が年をまたぐと 1 月の列は翌年にする
function toISODate(year: string, dateStr: string, firstDateStr: string): string {
  const match = dateStr.match(/(\d+)\/(\d+)/);
  if (!match?.[1] || !match[2]) return "";
  const firstMonth = Number(firstDateStr.match(/(\d+)\//)?.[1] ?? match[1]);
  const fullYear = Number(match[1]) < firstMonth ? Number(year) + 1 : Number(year);
  const month = match[1].padStart(2, "0");
  const day = match[2].padStart(2, "0");
  return `${fullYear}-${month}-${day}`;
}

function isoDates({ year, dates }: EdogawaHeader): string[] {
  return dates.map((date) => toISODate(year, date, dates[0] ?? date)).filter(Boolean);
}

async function readHeader(page: Page): Promise<EdogawaHeader> {
  const headerCells = await page.locator("table").first().locator("thead tr th").all();

  const firstCell = headerCells[0];
  if (!firstCell) throw new Error("No header cells found in table");
  const firstHeader = await firstCell.innerText();
  const yearMatch = firstHeader.match(/(\d{4})\//);
  const year = yearMatch?.[1] ?? new Date().getFullYear().toString();

  // 先頭 2 列は部屋名と定員
  const dates: string[] = [];
  for (let i = 2; i < headerCells.length; i++) {
    const cell = headerCells[i];
    if (!cell) continue;
    const text = await cell.innerText();
    dates.push(text.trim());
  }
  return { year, dates };
}

async function readRows(page: Page): Promise<EdogawaPeriod["rows"]> {
  const bodyRows = await page.locator("table").first().locator("tbody tr").all();
  const rows: { roomName: string; statuses: string[] }[] = [];

  for (const row of bodyRows) {
    const cells = await row.locator("td").all();
    if (cells.length < 3) continue;

    const firstTd = cells[0];
    if (!firstTd) continue;
    const roomName = (await firstTd.innerText()).trim();
    const statuses: string[] = [];
    for (let i = 2; i < cells.length; i++) {
      const cell = cells[i];
      if (!cell) continue;
      const text = (await cell.innerText()).trim();
      statuses.push(text);
    }
    rows.push({ roomName, statuses });
  }

  return rows;
}

// 表は前の期間のものが残ったまま差し替わるので、表の有無では読み込み完了を判定できない。
// 読み込み中は body の loading-indicator が次のクリックを奪う
async function waitForLoaded(page: Page): Promise<void> {
  await page.waitForFunction(
    () => !document.body.classList.contains("loading-indicator"),
    undefined,
    { timeout: 30_000 }
  );
}

async function searchFacility(page: Page, target: EdogawaTarget): Promise<void> {
  await page.goto("https://www.shisetsuyoyaku.city.edogawa.tokyo.jp/user/Home");
  await page.getByRole("button", { name: target.category, exact: true }).click();
  await page.getByRole("heading", { name: "施設選択" }).waitFor();

  const facilityLabel = page.locator("label").filter({
    has: page.getByText(target.facilityName, { exact: true }),
  });
  while (!(await facilityLabel.isVisible())) {
    const loadMore = page.locator('button:has-text("さらに読み込む")');
    if ((await loadMore.count()) === 0) break;
    await loadMore.click();
    await page.waitForTimeout(500);
  }

  await facilityLabel.click();
  await page.locator('button:has-text("次へ進む")').click();
  await page.getByRole("heading", { name: "施設別空き状況" }).waitFor();
  await page.locator("table thead th").first().waitFor();
}

async function searchInNewSession(page: Page, target: EdogawaTarget): Promise<void> {
  // 同じセッションで入り直すと、応答待ちの要求が残っていることがある
  await page.context().clearCookies();
  await searchFacility(page, target);
}

async function showDivision(page: Page, division: string): Promise<void> {
  const filterSection = page.locator("#otherCondition");
  if (!(await filterSection.isVisible())) {
    await page.locator('button:has-text("その他の条件で絞り込む")').click();
    await filterSection.waitFor({ state: "visible" });
  }
  // Bootstrap custom-radio は input が隠れているため label を直接クリックする
  await filterSection.getByText(division, { exact: true }).click();
  await page.locator('button:has-text("表示")').click();
  await waitForLoaded(page);
  await page.locator("table thead th").first().waitFor();
}

async function showDivisionAfterTruncation(
  page: Page,
  target: EdogawaTarget,
  division: string
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await searchInNewSession(page, target);
      await showDivision(page, division);
      return;
    } catch (e) {
      // 握りつぶして先へ進むと、この区分の無い予約状況で D1 の前回の値を置き換えてしまう
      if (attempt >= MAX_SEARCHES_AFTER_TRUNCATION) throw e;
      console.warn(`${division}の検索に失敗。検索し直す: ${String(e)}`);
    }
  }
}

async function goNextPeriod(page: Page): Promise<boolean> {
  const nextButton = page.locator('button:has-text("次の期間")');
  if ((await nextButton.count()) === 0) return false;
  await nextButton.click();
  await waitForLoaded(page);
  await page.locator("table thead th").first().waitFor();
  return true;
}

// 表示の開始日を直接指定できるかを確かめていないので、最初の期間から送り直す
async function advanceTo(page: Page, date: string): Promise<void> {
  let shown = isoDates(await readHeader(page))[0] ?? "";
  while (shown < date && (await goNextPeriod(page))) {
    const next = isoDates(await readHeader(page))[0] ?? "";
    if (next <= shown) throw new Error(`次の期間を押しても ${shown} から進まない`);
    shown = next;
  }
}

export const scraper = defineScraper({
  municipality: "tokyo-edogawa",
  targets,
  horizon: (t) =>
    pagesForHorizon({
      startOffsetDays: 1,
      monthsAhead: t.monthsAhead ?? DEFAULT_MONTHS_AHEAD,
      unit: "day",
    }),
  facility: (t) => t.facilityName,
  context: (t) => ({ category: t.category }),
  outputs: (data, t) => {
    const roomNames = [...new Set(data.map((d) => d.room_name))];
    return roomNames.map((roomName) => ({
      fileName: `${t.facilityName}-${roomName}`,
      facilityName: t.facilityName,
      data: data.filter((d) => d.room_name === roomName),
    }));
  },

  async prepare(page, target) {
    await searchFacility(page, target);
    return page;
  },

  async extract(page, target, pageCount) {
    const output: EdogawaPeriod[] = [];
    let interrupted = false;

    for (const division of TIME_PERIOD_LABELS) {
      // 取り直しにも失敗したページは検索の途中で止まっていて、そのままでは次の区分を選べない
      if (interrupted) await showDivisionAfterTruncation(page, target, division);
      else await showDivision(page, division);
      interrupted = false;

      const pages = resumeByDate<EdogawaHeader, EdogawaPeriod>({
        readDays: () => readHeader(page),
        datesOf: isoDates,
        toItems: async (header) => [{ ...header, division, rows: await readRows(page) }],
        goNext: () => goNextPeriod(page),
        async reopen(date) {
          await searchInNewSession(page, target);
          await showDivision(page, division);
          await advanceTo(page, format(date, "yyyy-MM-dd"));
        },
      });
      const markInterrupted = (e: unknown): never => {
        interrupted = true;
        throw e;
      };
      const periods = await collectPaginated({
        maxPages: pageCount,
        label: `${target.facilityName} ${division}`,
        extractPage: (i) => pages.extractPage(i).catch(markInterrupted),
        goNext: (i) => pages.goNext(i).catch(markInterrupted),
        isDone: (collected) => collected.reduce((n, p) => n + p.dates.length, 0) >= pageCount,
      });
      output.push(...periods);
    }

    return output;
  },

  transform(extracted) {
    const slots: RawSlot[] = extracted.flatMap(({ division, year, dates, rows }) =>
      rows.flatMap(({ roomName, statuses }) =>
        dates.flatMap((dateStr, i) => {
          const date = toISODate(year, dateStr, dates[0] ?? dateStr);
          if (!date) return [];
          return [{ roomName, date, division, status: statuses[i] ?? "" }];
        })
      )
    );
    return rawSlotsToOutput(slots, DIVISION_MAP, STATUS_MAP);
  },
});
