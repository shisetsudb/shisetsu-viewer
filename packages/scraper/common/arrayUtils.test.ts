import assert from "node:assert/strict";
import { test } from "node:test";

import { stripTrailingEmptyValue } from "./arrayUtils.ts";

test("末尾の空文字と空白だけの要素を落とす", () => {
  assert.deepEqual(stripTrailingEmptyValue(["○", "×", " ", ""]), ["○", "×"]);
});

test("途中の空要素は位置を保つために残す", () => {
  assert.deepEqual(stripTrailingEmptyValue(["○", "", "×", ""]), ["○", "", "×"]);
});

test("残す要素の空白は削らない", () => {
  assert.deepEqual(stripTrailingEmptyValue([" ○ ", "\n"]), [" ○ "]);
});

test("全要素が空なら空配列を返す", () => {
  assert.deepEqual(stripTrailingEmptyValue(["", " "]), []);
  assert.deepEqual(stripTrailingEmptyValue([]), []);
});
