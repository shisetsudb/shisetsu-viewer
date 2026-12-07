import type { Page } from "@playwright/test";
import { addDays, format } from "date-fns";

import { collectPaginated } from "../common/paginate.ts";
import { type RawSlot, rawSlotsToOutput } from "../common/reservation.ts";
import type { Division, Status, TransformOutput } from "../common/types.ts";

// 応答は Shift_JIS で、Node 側の page.request は TLS の legacy renegotiation で落ちる。
// 取得はページ内の fetch に任せ、画面の formMain から FormData を作る（action はルートで違う）。
// 順序外の POST はセッションごと無効になるので、画面を経由せず URL を直接叩かない。

const DISPLAY_DAYS = 31;
const START_DATE_REJECTED = "表示開始日 の入力内容に誤りがあります";

export interface EshisetsuTarget {
  /** 施設キーから自治体コード（131199_）を除いた形（例: 001_01_04_01） */
  roomKeys: string[];
  /** 「施設を指定する」の種類コード（例: 001） */
  typeCode: string;
  /** 例: 131199_001_01_001 */
  locationCode: string;
  /** カレンダー上の表記（定員つき、全角空白を含むことがある） */
  roomNames: string[];
  monthsAhead: number;
}

export interface EshisetsuConfig {
  /** 末尾スラッシュ必須 */
  baseUrl: string;
  divisionMap: Readonly<Record<string, Division>>;
  statusMap: Readonly<Record<string, Status>>;
  /** scraper 側 `horizon.startOffsetDays` と揃える */
  startOffsetDays: number;
  outOfPeriodStatus: string;
}

export interface EshisetsuRoom {
  roomName: string;
  days: string[];
  rows: { division: string; statuses: string[] }[];
}

const TOKEN =
  /<p class="day">(\d+)月<br\s*\/?>(\d+)日|<td[^>]*class="facmds"[^>]*><strong>([^<]*)<\/strong>|<td class="facmdstime">([^<]*)<br\s*\/?>([^<]*)<\/td>|<td class="(?!facmds)[^"]*"[^>]*>\s*<img[^>]*\balt="([^"]*)"/g;

// 見出しは「09:00 ～<br />12:00」。DIVISION_MAP のキーは空白なしの「09:00-12:00」
function normalizeTime(from: string, to: string): string {
  return `${from.replace(/\s/g, "").replace(/[～〜]$/, "")}-${to.replace(/\s/g, "")}`;
}

export function parseCalendar(html: string): EshisetsuRoom[] {
  const rooms: EshisetsuRoom[] = [];
  let days: string[] = [];
  let sawRoom = false;
  let current: EshisetsuRoom | undefined;
  for (const m of html.matchAll(TOKEN)) {
    if (m[1] !== undefined) {
      // 部屋ごとに見出し行が繰り返される。部屋の行が済んでから来た見出しは次の部屋のもの
      if (sawRoom) {
        days = [];
        sawRoom = false;
      }
      days.push(`${m[1]}/${m[2]}`);
    } else if (m[3] !== undefined) {
      sawRoom = true;
      current = { roomName: m[3].trim(), days: [...days], rows: [] };
      rooms.push(current);
    } else if (m[4] !== undefined && m[5] !== undefined) {
      current?.rows.push({ division: normalizeTime(m[4], m[5]), statuses: [] });
    } else if (m[6] !== undefined) {
      current?.rows.at(-1)?.statuses.push(m[6]);
    }
  }
  return rooms;
}

// evaluate の中で直接 submit すると、遷移で評価中のコンテキストが壊れて evaluate が投げる
async function submitStep(page: Page, script: string, nextUrl: RegExp): Promise<void> {
  await page.evaluate((s) => {
    setTimeout(() => new Function(s)(), 0);
  }, script);
  await page.waitForURL(nextUrl, { waitUntil: "load" });
}

async function fetchBlock(page: Page, start: Date): Promise<string> {
  return page.evaluate(
    async ({ y, m, d }) => {
      const form = document.getElementById("formMain");
      if (!(form instanceof HTMLFormElement)) throw new Error("formMain がありません");
      const data = new FormData(form);
      data.set("action", "Setup");
      data.set("optYear", y);
      data.set("optMonth", m);
      data.set("optDay", d);
      data.set("radioshow", "month");
      const response = await fetch(form.getAttribute("action") ?? "", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(
          [...data.entries()].flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))
        ).toString(),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return new TextDecoder("shift_jis").decode(await response.arrayBuffer());
    },
    { y: format(start, "yyyy"), m: format(start, "MM"), d: format(start, "dd") }
  );
}

export function eshisetsuHooks(config: EshisetsuConfig): {
  prepare: (page: Page, target: EshisetsuTarget) => Promise<Page>;
  extract: (page: Page, target: EshisetsuTarget, pageCount: number) => Promise<RawSlot[]>;
  transform: (extracted: RawSlot[], target: EshisetsuTarget) => TransformOutput;
  expectedRooms: (target: EshisetsuTarget) => readonly string[];
} {
  return {
    async prepare(page, target) {
      await page.goto(new URL("menu/Welcome.cgi", config.baseUrl).href);
      await submitStep(page, "isSubmitDataSet('Guest')", /Login\.cgi/);
      await submitStep(page, "oneClickSubmit('txtFunctionCode','Enter','Yoyaku')", /Menu\.cgi/);
      await submitStep(
        page,
        "oneClickSubmit('txtSelectKey','Enter','1')",
        /yoyaku\/QueryMethodSelect\.cgi/
      );
      await submitStep(
        page,
        `oneClickSubmit('txtLocationCode','Enter','${target.typeCode}')`,
        /ShishuSelect\.cgi/
      );
      await submitStep(
        page,
        `oneClickSubmit('txtLocationCode','Enter','${target.locationCode}')`,
        /LocationSelect\.cgi/
      );
      const picked = await page.evaluate((keys) => {
        let n = 0;
        for (const row of document.querySelectorAll("tr[onclick*=chng_chkboxImage]")) {
          const m = row.getAttribute("onclick")?.match(/chng_chkboxImage\('([^']+)','\d+_([^']+)'/);
          const hidden = m?.[1] === undefined ? null : document.getElementById(m[1]);
          if (m?.[2] !== undefined && keys.includes(m[2]) && hidden instanceof HTMLInputElement) {
            hidden.value = `131199_${m[2]}`;
            n++;
          }
        }
        return n;
      }, target.roomKeys);
      if (picked !== target.roomKeys.length) {
        throw new Error(
          `eshisetsu: 部屋を ${target.roomKeys.length} 件選ぶはずが ${picked} 件でした`
        );
      }
      await submitStep(page, "isSubmitDataSet('Enter')", /ShisetsuSelect\.cgi/);
      await page.waitForSelector("td.facmds");
      return page;
    },

    async extract(page, target, pageCount) {
      const start = addDays(new Date(), config.startOffsetDays);
      return collectPaginated({
        maxPages: pageCount,
        label: target.roomNames.join("・"),
        extractPage: async (pageIndex) => {
          const blockStart = addDays(start, pageIndex * DISPLAY_DAYS);
          const html = await fetchBlock(page, blockStart);
          // 受付期間の終わりを過ぎた開始日は拒否される。これがサイトの公開期間の終わり
          if (pageIndex > 0 && html.includes(START_DATE_REJECTED)) return null;
          const rooms = parseCalendar(html).filter((room) =>
            target.roomNames.includes(room.roomName)
          );
          const missing = target.roomNames.filter((n) => !rooms.some((r) => r.roomName === n));
          if (missing.length > 0) {
            throw new Error(`eshisetsu: 部屋が見つかりません: ${missing.join(", ")}`);
          }
          const slots = rooms.flatMap((room) =>
            room.rows.flatMap((row) =>
              row.statuses.map((status, i) => {
                const date = addDays(blockStart, i);
                if (room.days[i] !== format(date, "M/d")) {
                  throw new Error(
                    `eshisetsu: ${room.roomName} の ${i + 1} 列目が ${room.days[i]} で、${format(date, "M/d")} のはずです`
                  );
                }
                return {
                  roomName: room.roomName,
                  date: format(date, "yyyy-MM-dd"),
                  division: row.division,
                  status,
                };
              })
            )
          );
          // 全部屋が全コマ期間外なら、その先は受付していない
          if (pageIndex > 0 && slots.every((s) => s.status === config.outOfPeriodStatus)) {
            return null;
          }
          return slots;
        },
        goNext: async () => true,
      });
    },

    transform(extracted) {
      return rawSlotsToOutput(extracted, config.divisionMap, config.statusMap);
    },

    expectedRooms: (target) => target.roomNames,
  };
}
