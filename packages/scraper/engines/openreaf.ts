import type { Locator, Page } from "@playwright/test";

import { stripTrailingEmptyValue } from "../common/arrayUtils.ts";
import { toISODateString } from "../common/dateUtils.ts";
import { type DiscoveredTarget, isMusicLikely } from "../common/discover.ts";
import { MaintenanceWindowError } from "../common/errors.ts";
import { collectPaginated } from "../common/paginate.ts";
import { getCellValue } from "../common/playwrightUtils.ts";
import { type RawSlot, rawSlotsToOutput } from "../common/reservation.ts";
import type { Division, Status, TransformOutput } from "../common/types.ts";

export interface OpenreafConfig {
  baseUrl: string;
  divisionMap: Readonly<Record<string, Division>>;
  statusMap: Readonly<Record<string, Status>>;
  /** 室場リンクに「（定員90名）」等のサフィックスが付く自治体は "prefix" */
  roomLinkMatch?: "exact" | "prefix";
}

export interface OpenreafTarget {
  facilityName: string;
  roomName: string;
  links: string[];
}

type OpenreafDay = { date: string; header: string[]; row: string[] };

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function extractDay(page: Page): Promise<OpenreafDay> {
  const caption = page.locator('//*[@id="right"]/form/table[1]');
  await caption.waitFor();
  const date = await caption.locator("th").innerText();
  const table = page.locator('//*[@id="right"]/form/table[2]');
  await table.waitFor();
  const lines = await Promise.all(
    (await table.locator("tr").all()).map(async (line) => await line.locator("th,td").all())
  );
  const texts: string[][] = [];
  for (const [index, cells] of lines.entries()) {
    const read = index % 2 === 0 ? (cell: Locator) => cell.innerText() : getCellValue;
    texts.push(await Promise.all(cells.map(read)));
  }
  return { date, ...mergeBanks(texts) };
}

// 時間区分が多い部屋はテーブルが「ヘッダー行 + データ行」の複数バンクに折り返される
export function mergeBanks(lines: readonly (readonly string[])[]): {
  header: string[];
  row: string[];
} {
  const header: string[] = [];
  const row: string[] = [];
  for (let i = 0; i < lines.length; i += 2) {
    header.push(...stripTrailingEmptyValue((lines[i] ?? []).map((v) => v.trim())));
    row.push(...stripTrailingEmptyValue((lines[i + 1] ?? []).map((v) => v.trim())));
  }
  return { header, row };
}

const NAV_LINK_RE =
  /^(次の一覧|前の一覧|もどる|戻る|メニュー|トップ|ヘルプ|ログイン|申込|色・文字サイズ|文字サイズ)/;

// 抽選月のセルは「抽選(2)」のように応募数が付く。数で別の状態にしない
const LOTTERY_WITH_COUNT_RE = /^抽選[(（]\d+[)）]$/;

export function stripCapacitySuffix(roomLink: string): string {
  return roomLink.replace(/[（(]定員\s*\d+\s*名[）)]$/, "").trim();
}

async function assertNotClosed(page: Page): Promise<void> {
  const notice = page.getByText(/メンテナンス中のため.*一時停止しています/).first();
  if ((await notice.count()) === 0) return;
  // 文言だけで決めない。営業中のトップに載った休止のお知らせでも、取得を飛ばしてしまう
  if ((await page.getByRole("link", { name: "空き状況の確認" }).count()) > 0) return;
  throw new MaintenanceWindowError(`サイトが休止中: ${(await notice.innerText()).split("\n")[0]}`);
}

/** 各リストへは毎回トップから辿り直す。フォーム遷移が混ざるため goBack が安全でない */
export async function discoverOpenreafTargets(
  page: Page,
  opts: Pick<OpenreafConfig, "baseUrl">
): Promise<DiscoveredTarget[]> {
  const MAX_LIST_PAGES = 20;

  async function listItemLinks(): Promise<string[]> {
    const scope = (await page.locator("#right").count()) > 0 ? page.locator("#right") : page;
    const texts = await scope.locator("a").allInnerTexts();
    return texts.map((t) => t.trim()).filter((t) => t !== "" && !NAV_LINK_RE.test(t));
  }

  async function goToList(path: string[]): Promise<void> {
    await page.goto(opts.baseUrl);
    await page.getByRole("link", { name: "空き状況の確認" }).click();
    await page.getByRole("link", { name: "施設で確認" }).click();
    for (const link of path) {
      await page.getByRole("link", { name: link, exact: true }).click();
    }
  }

  async function listAllPages(path: string[]): Promise<{ pagePath: string[]; items: string[] }[]> {
    const pages: { pagePath: string[]; items: string[] }[] = [];
    await goToList(path);
    const clicks: string[] = [];
    for (let i = 0; i < MAX_LIST_PAGES; i++) {
      pages.push({ pagePath: [...path, ...clicks], items: await listItemLinks() });
      const next = page.getByRole("link", { name: "次の一覧", exact: true });
      if ((await next.count()) === 0) break;
      await next.click();
      clicks.push("次の一覧");
    }
    return pages;
  }

  const targets: DiscoveredTarget[] = [];
  for (const categoryPage of await listAllPages([])) {
    for (const category of categoryPage.items) {
      for (const facilityPage of await listAllPages([...categoryPage.pagePath, category])) {
        for (const facility of facilityPage.items) {
          for (const roomPage of await listAllPages([...facilityPage.pagePath, facility])) {
            for (const roomLink of roomPage.items) {
              const roomName = stripCapacitySuffix(roomLink);
              targets.push({
                facilityName: facility,
                roomName,
                category,
                musicLikely: isMusicLikely(facility, roomName),
                target: {
                  facilityName: facility,
                  roomName,
                  links: [...roomPage.pagePath, roomLink],
                },
              });
            }
          }
        }
      }
    }
  }
  return targets;
}

export function openreafHooks(config: OpenreafConfig): {
  prepare: (page: Page, target: OpenreafTarget) => Promise<Page>;
  extract: (page: Page, target: OpenreafTarget, pageCount: number) => Promise<OpenreafDay[]>;
  transform: (extracted: OpenreafDay[], target: OpenreafTarget) => TransformOutput;
  discover: (page: Page) => Promise<DiscoveredTarget[]>;
} {
  return {
    async prepare(page, target) {
      await page.goto(config.baseUrl);
      await assertNotClosed(page);
      await page.getByRole("link", { name: "空き状況の確認" }).click();
      await page.getByRole("link", { name: "施設で確認" }).click();
      for (const [index, link] of target.links.entries()) {
        const isRoom = index === target.links.length - 1;
        const usePrefix = isRoom && config.roomLinkMatch === "prefix";
        const name = usePrefix ? new RegExp("^" + escapeRegExp(link)) : link;
        await page.getByRole("link", { name, exact: !usePrefix }).click();
      }
      // 上限は予約公開期間（数ヶ月先）を十分に超える値。構造変化時に無限ループせず明確に失敗させる
      const MAX_DAY_NEXT_CLICKS = 366;
      for (let i = 0; (await page.locator("table.calendar a").count()) === 0; i++) {
        if (i >= MAX_DAY_NEXT_CLICKS) {
          throw new Error(
            `openreafHooks.prepare: calendar link not found after ${MAX_DAY_NEXT_CLICKS} day-next clicks (${target.facilityName} ${target.roomName})`
          );
        }
        await page.locator("a.day-next").click();
      }
      await page.locator("table.calendar a").nth(0).click();
      return page;
    },

    async extract(page, target, pageCount) {
      return collectPaginated({
        maxPages: pageCount,
        label: `${target.facilityName} ${target.roomName}`,
        extractPage: async () => [await extractDay(page)],
        goNext: async () => {
          const nextLink = page.locator("a.day-next");
          if ((await nextLink.count()) === 0) return false;
          await nextLink.click();
          return true;
        },
      });
    },

    transform(extracted, target) {
      const slots: RawSlot[] = extracted.flatMap(({ date, header, row }) =>
        row.map((status, index) => ({
          roomName: target.roomName,
          date: toISODateString(date),
          division: header[index] ?? "",
          status: status.replace(LOTTERY_WITH_COUNT_RE, "抽選"),
        }))
      );
      return rawSlotsToOutput(slots, config.divisionMap, config.statusMap);
    },

    discover(page) {
      return discoverOpenreafTargets(page, config);
    },
  };
}
