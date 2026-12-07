import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseCalendar } from "./eshisetsu.ts";

const day = (m: number, d: number) =>
  `<th scope="col"><p class="day">${m}月<br />${d}日<br /><img src="c.gif" alt="月曜日" /></p></th>`;
const cell = (cls: string, alt: string) =>
  `<td class="${cls}"><img src="x.png" alt="${alt}" title="${alt}" class="pngfix" /></td>`;

const TWO_ROOMS =
  `<table><tr><th colspan="2"><a><img alt="前の7日分ボタン" /></a></th>${day(12, 31)}${day(1, 1)}</tr>` +
  `<tr><td rowspan="4"  class="facmds"><strong>大ホール（１２６３名）</strong></td></tr>` +
  `<tr><td class="facmdstime">09:00 ～<br />12:00</td>${cell("weekday", "空いています")}${cell("hol", "休館日です")}</tr>` +
  `<tr><td class="facmdstime">13:00 ～<br />16:30</td>${cell("weekday", "予約済みです")}${cell("hol", "施設を利用できません")}</tr>` +
  `<tr><th colspan="2"></th>${day(12, 31)}${day(1, 1)}</tr>` +
  `<tr><td rowspan="3"  class="facmds"><strong>第１練習室（１５名）</strong></td></tr>` +
  `<tr><td class="facmdstime">09:00 ～<br />11:30</td>${cell("weekday", "空いています")}${cell("hol", "空いています")}</tr></table>`;

describe("eshisetsu", () => {
  describe("parseCalendar", () => {
    it("部屋ごとに見出しの月日・コマの時刻・状態を読む", () => {
      assert.deepEqual(parseCalendar(TWO_ROOMS), [
        {
          roomName: "大ホール（１２６３名）",
          days: ["12/31", "1/1"],
          rows: [
            { division: "09:00-12:00", statuses: ["空いています", "休館日です"] },
            { division: "13:00-16:30", statuses: ["予約済みです", "施設を利用できません"] },
          ],
        },
        {
          roomName: "第１練習室（１５名）",
          days: ["12/31", "1/1"],
          rows: [{ division: "09:00-11:30", statuses: ["空いています", "空いています"] }],
        },
      ]);
    });

    it("部屋の行が無ければ空配列を返す", () => {
      assert.deepEqual(parseCalendar("<html><body>メッセージ</body></html>"), []);
    });
  });
});
