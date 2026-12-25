import assert from "node:assert/strict";
import { test } from "node:test";

import { getReservationSystem } from "@shisetsu-viewer/shared";

import { isWithinMaintenanceWindow } from "./maintenanceWindow.ts";

function atJstHour(hour: number): Date {
  const utcHour = (hour - 9 + 24) % 24;
  return new Date(Date.UTC(2026, 6, 11, utcHour, 30, 0));
}

test("窓 [2,5): 開始時は含む、終了時は含まない（半開区間）", () => {
  assert.equal(isWithinMaintenanceWindow([2, 5], atJstHour(1)), false);
  assert.equal(isWithinMaintenanceWindow([2, 5], atJstHour(2)), true);
  assert.equal(isWithinMaintenanceWindow([2, 5], atJstHour(3)), true);
  assert.equal(isWithinMaintenanceWindow([2, 5], atJstHour(4)), true);
  assert.equal(isWithinMaintenanceWindow([2, 5], atJstHour(5)), false);
  assert.equal(isWithinMaintenanceWindow([2, 5], atJstHour(13)), false);
});

test("日跨ぎ窓 [22,5): 22時〜翌4時を含む", () => {
  assert.equal(isWithinMaintenanceWindow([22, 5], atJstHour(21)), false);
  assert.equal(isWithinMaintenanceWindow([22, 5], atJstHour(22)), true);
  assert.equal(isWithinMaintenanceWindow([22, 5], atJstHour(23)), true);
  assert.equal(isWithinMaintenanceWindow([22, 5], atJstHour(0)), true);
  assert.equal(isWithinMaintenanceWindow([22, 5], atJstHour(4)), true);
  assert.equal(isWithinMaintenanceWindow([22, 5], atJstHour(5)), false);
  assert.equal(isWithinMaintenanceWindow([22, 5], atJstHour(12)), false);
});

test("UTC→JST 変換が正しい（UTC 17:30 = JST 02:30 は窓内）", () => {
  assert.equal(isWithinMaintenanceWindow([2, 5], new Date(Date.UTC(2026, 6, 11, 17, 30))), true);
  assert.equal(isWithinMaintenanceWindow([2, 5], new Date(Date.UTC(2026, 6, 11, 4, 30))), false);
});

const jst = (dateTime: string) => new Date(`${dateTime}:00+09:00`);

test("曜日の無い窓は、どの曜日でも窓内になる", () => {
  for (let day = 20; day <= 26; day++) {
    assert.equal(isWithinMaintenanceWindow([0, 8], jst(`2026-12-${day}T03:00`)), true);
  }
});

test("曜日つきの窓は、JST でその曜日の時間帯だけ窓内になる", () => {
  assert.equal(isWithinMaintenanceWindow([0, 8, "thu"], jst("2026-12-23T23:59")), false);
  assert.equal(isWithinMaintenanceWindow([0, 8, "thu"], jst("2026-12-24T00:00")), true);
  assert.equal(isWithinMaintenanceWindow([0, 8, "thu"], jst("2026-12-24T07:59")), true);
  assert.equal(isWithinMaintenanceWindow([0, 8, "thu"], jst("2026-12-24T08:00")), false);
  for (const day of [20, 21, 22, 23, 25, 26]) {
    assert.equal(isWithinMaintenanceWindow([0, 8, "thu"], jst(`2026-12-${day}T03:00`)), false);
  }
});

test("曜日つきの日跨ぎ窓は、その曜日に始まって翌日に終わる", () => {
  assert.equal(isWithinMaintenanceWindow([22, 5, "sat"], jst("2026-12-26T04:59")), false);
  assert.equal(isWithinMaintenanceWindow([22, 5, "sat"], jst("2026-12-26T21:59")), false);
  assert.equal(isWithinMaintenanceWindow([22, 5, "sat"], jst("2026-12-26T22:00")), true);
  assert.equal(isWithinMaintenanceWindow([22, 5, "sat"], jst("2026-12-27T04:59")), true);
  assert.equal(isWithinMaintenanceWindow([22, 5, "sat"], jst("2026-12-27T05:00")), false);
  assert.equal(isWithinMaintenanceWindow([22, 5, "sat"], jst("2026-12-27T22:00")), false);
});

test("シンフォニーヒルズは木曜 0〜8 時だけ窓内で、同じ時間帯のほかの曜日と木曜 8 時以降は取りに行く", () => {
  const window = getReservationSystem("tokyo-katsushika-symphony-hills")?.maintenanceWindowJst;
  assert.ok(window);
  assert.equal(isWithinMaintenanceWindow(window, jst("2026-12-24T00:53")), true);
  assert.equal(isWithinMaintenanceWindow(window, jst("2026-12-24T01:38")), true);
  assert.equal(isWithinMaintenanceWindow(window, jst("2026-12-23T00:57")), false);
  assert.equal(isWithinMaintenanceWindow(window, jst("2026-12-10T08:31")), false);
});
