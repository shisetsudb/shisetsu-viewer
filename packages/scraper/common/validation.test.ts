import assert from "node:assert/strict";
import { test } from "node:test";

import type { TransformOutput } from "./types.ts";
import { findMissingRooms } from "./validation.ts";

function row(room_name: string, date: string): TransformOutput[number] {
  return {
    room_name,
    date,
    reservation: { RESERVATION_DIVISION_MORNING: "RESERVATION_STATUS_VACANT" },
  };
}

test("findMissingRooms は期待した部屋のうち出力に 1 行も無いものを期待の順に返す", () => {
  const output = [row("ホール", "2026-12-06"), row("ホール", "2026-12-07")];
  assert.deepEqual(findMissingRooms(output, ["練習室", "ホール", "和室"]), ["練習室", "和室"]);
});

test("findMissingRooms は全部屋が揃っていれば空配列を返す", () => {
  const output = [row("ホール", "2026-12-06"), row("練習室", "2026-12-06")];
  assert.deepEqual(findMissingRooms(output, ["ホール", "練習室"]), []);
});

test("findMissingRooms は期待が無ければ空配列を返す", () => {
  assert.deepEqual(findMissingRooms([row("ホール", "2026-12-06")], []), []);
});

test("findMissingRooms は部屋名を完全一致で比べる", () => {
  assert.deepEqual(findMissingRooms([row("第１練習室", "2026-12-06")], ["練習室"]), ["練習室"]);
});
