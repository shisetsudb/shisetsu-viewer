import assert from "node:assert/strict";
import { test } from "node:test";

import { toISODateString } from "./dateUtils.ts";

test("西暦の年月日を ISO 日付にし、月日を 2 桁に揃える", () => {
  assert.equal(toISODateString("2026年1月5日"), "2026-01-05");
  assert.equal(toISODateString("2026年12月25日"), "2026-12-25");
});

test("曜日などの後ろの文字は読み飛ばす", () => {
  assert.equal(toISODateString("2026年12月5日(土)"), "2026-12-05");
  assert.equal(toISODateString("令和8年12月5日（土）"), "2026-12-05");
});

test("令和・平成・昭和を西暦に直す", () => {
  assert.equal(toISODateString("令和8年1月9日"), "2026-01-09");
  assert.equal(toISODateString("平成31年4月30日"), "2019-04-30");
  assert.equal(toISODateString("昭和64年1月7日"), "1989-01-07");
});

test("元年は 1 年として数える", () => {
  assert.equal(toISODateString("令和元年5月1日"), "2019-05-01");
  assert.equal(toISODateString("平成元年1月8日"), "1989-01-08");
});

test("数字に続く記号は年月日に含めない", () => {
  assert.equal(toISODateString("2026年|12月|5日"), "2026-12-05");
});

test("年月日のどれかが読めなければ投げる", () => {
  assert.throws(() => toISODateString(""), /日付を解釈できません: ""/);
  assert.throws(() => toISODateString("12月5日"), /日付を解釈できません/);
  assert.throws(() => toISODateString("令和8年12月"), /日付を解釈できません/);
});
