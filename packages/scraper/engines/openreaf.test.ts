import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { mergeBanks, openreafHooks, stripCapacitySuffix } from "./openreaf.ts";

const hooks = openreafHooks({
  baseUrl: "https://example.invalid/",
  divisionMap: {
    "": "RESERVATION_DIVISION_INVALID",
    "9:00-12:00": "RESERVATION_DIVISION_MORNING",
    "13:00-17:00": "RESERVATION_DIVISION_AFTERNOON",
    "18:00-22:00": "RESERVATION_DIVISION_EVENING",
  },
  statusMap: {
    "": "RESERVATION_STATUS_INVALID",
    "○": "RESERVATION_STATUS_VACANT",
    "×": "RESERVATION_STATUS_STATUS_2",
    休館: "RESERVATION_STATUS_STATUS_4",
    抽選: "RESERVATION_STATUS_STATUS_7",
  },
});

const target = {
  facilityName: "滝野川会館",
  roomName: "大ホール",
  links: ["集会施設", "滝野川会館"],
};

describe("openreaf", () => {
  describe("mergeBanks", () => {
    it("見出し行とデータ行の組を区分と状態に分け、前後の空白を削る", () => {
      assert.deepEqual(
        mergeBanks([
          [" 9:00-12:00 ", "13:00-17:00"],
          ["○\n", " ×"],
        ]),
        {
          header: ["9:00-12:00", "13:00-17:00"],
          row: ["○", "×"],
        }
      );
    });

    it("折り返した複数バンクを順につなぎ、各行の末尾の空セルは落とす", () => {
      assert.deepEqual(
        mergeBanks([
          ["9:00-10:00", "10:00-11:00", "", ""],
          ["○", "×", "", ""],
          ["11:00-12:00", ""],
          ["休館", ""],
        ]),
        {
          header: ["9:00-10:00", "10:00-11:00", "11:00-12:00"],
          row: ["○", "×", "休館"],
        }
      );
    });

    it("途中の空セルは列の位置を保つために残す", () => {
      assert.deepEqual(
        mergeBanks([
          ["9:00-12:00", "13:00-17:00"],
          ["", "×"],
        ]),
        {
          header: ["9:00-12:00", "13:00-17:00"],
          row: ["", "×"],
        }
      );
    });

    it("データ行の無い最後の見出し行は見出しだけ足す", () => {
      assert.deepEqual(mergeBanks([["9:00-12:00"]]), { header: ["9:00-12:00"], row: [] });
    });
  });

  describe("stripCapacitySuffix", () => {
    it("末尾の定員表記を全角・半角の括弧とも落とす", () => {
      assert.equal(stripCapacitySuffix("多目的室（定員90名）"), "多目的室");
      assert.equal(stripCapacitySuffix("音楽室 (定員 30 名)"), "音楽室");
    });

    it("定員表記が無い、または末尾でなければそのまま返す", () => {
      assert.equal(stripCapacitySuffix("大ホール"), "大ホール");
      assert.equal(stripCapacitySuffix("（定員90名）多目的室"), "（定員90名）多目的室");
    });
  });

  describe("transform", () => {
    it("日ごとの見出しと状態を target の部屋名で区分ごとの予約にまとめる", () => {
      const output = hooks.transform(
        [
          { date: "令和8年12月5日(土)", header: ["9:00-12:00", "13:00-17:00"], row: ["○", "×"] },
          {
            date: "令和8年12月6日(日)",
            header: ["9:00-12:00", "13:00-17:00"],
            row: ["休館", "休館"],
          },
        ],
        target
      );
      assert.deepEqual(output, [
        {
          room_name: "大ホール",
          date: "2026-12-05",
          reservation: {
            RESERVATION_DIVISION_MORNING: "RESERVATION_STATUS_VACANT",
            RESERVATION_DIVISION_AFTERNOON: "RESERVATION_STATUS_STATUS_2",
          },
        },
        {
          room_name: "大ホール",
          date: "2026-12-06",
          reservation: {
            RESERVATION_DIVISION_MORNING: "RESERVATION_STATUS_STATUS_4",
            RESERVATION_DIVISION_AFTERNOON: "RESERVATION_STATUS_STATUS_4",
          },
        },
      ]);
    });

    it("応募数つきの「抽選(n)」は数によらず「抽選」として扱う", () => {
      const output = hooks.transform(
        [
          {
            date: "令和10年1月5日(水)",
            header: ["9:00-12:00", "13:00-17:00", "18:00-22:00"],
            row: ["抽選(0)", "抽選(12)", "抽選（3）"],
          },
        ],
        target
      );
      assert.deepEqual(output[0]?.reservation, {
        RESERVATION_DIVISION_MORNING: "RESERVATION_STATUS_STATUS_7",
        RESERVATION_DIVISION_AFTERNOON: "RESERVATION_STATUS_STATUS_7",
        RESERVATION_DIVISION_EVENING: "RESERVATION_STATUS_STATUS_7",
      });
    });
  });
});
