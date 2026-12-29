import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Page } from "@playwright/test";

import { MaintenanceWindowError } from "../common/errors.ts";
import {
  buildSlots,
  formatKomaTime,
  parseHeading,
  pKashikanHooks,
  type PKashikanRawPage,
} from "./pKashikan.ts";

const target = {
  facilityName: "ココキタ",
  roomName: "スタジオ1",
  komas: ["9:00-11:45", "12:00-14:45", "15:00-17:45", "18:00-20:45"],
};

/** 実サイトの見出し（全角チルダ・NBSP・タブを含む） */
const HEADING = "2026(令和 8)年12月30日 (水)～  スタジオ1 (80人)";

function page(rows: PKashikanRawPage["rows"]): PKashikanRawPage {
  return { heading: HEADING, rows };
}

function cells(...texts: string[]): { text: string; time: string }[] {
  return texts.map((text) => ({ text, time: "" }));
}

const ENTRY = "期間 の空きを見る";
const STOP_NOTICE = "システム停止期間";

function fakePage(visibleTexts: readonly string[]): { fake: Page; clicked: string[] } {
  const clicked: string[] = [];
  const locator = (text: string) => {
    const visible = visibleTexts.includes(text);
    const act = async () => {
      if (!visible) throw new Error(`Timeout: ${text}`);
    };
    return {
      first: () => locator(text),
      isVisible: async () => visible,
      waitFor: act,
      click: async () => {
        await act();
        clicked.push(text);
      },
    };
  };
  const fake = { goto: async () => null, waitForNavigation: async () => null, getByText: locator };
  return { fake: fake as unknown as Page, clicked };
}

const { prepare } = pKashikanHooks({
  baseUrl: "https://example.com/",
  divisionMap: {},
  statusMap: {},
  startOffsetDays: 1,
  spacerWidth: "49px",
  selectBuilding: false,
});

describe("p-kashikan", () => {
  describe("prepare", () => {
    it("入口が無くシステム停止の告知が出ていれば、メンテナンス窓として投げる", async () => {
      const { fake, clicked } = fakePage([STOP_NOTICE]);
      await assert.rejects(prepare(fake, target), MaintenanceWindowError);
      assert.deepEqual(clicked, []);
    });

    it("停止の告知が出ていても、入口があれば室場まで進む", async () => {
      const { fake, clicked } = fakePage([STOP_NOTICE, ENTRY, target.roomName]);
      await prepare(fake, target);
      assert.deepEqual(clicked, [ENTRY, target.roomName]);
    });

    it("入口も告知も無ければ、入口が見つからないエラーのまま投げる", async () => {
      const { fake } = fakePage([]);
      await assert.rejects(prepare(fake, target), { name: "Error", message: `Timeout: ${ENTRY}` });
    });
  });

  describe("parseHeading", () => {
    it("先頭日と室場名を取り出す", () => {
      assert.deepEqual(parseHeading(HEADING), { startDate: "2026-12-30", roomName: "スタジオ1" });
    });

    it("1 桁の月日と、室場名の前方一致を区別する", () => {
      assert.deepEqual(parseHeading("2027(令和 9)年 1月 5日 (火)～  音楽スタジオ1 (8人)"), {
        startDate: "2027-01-05",
        roomName: "音楽スタジオ1",
      });
    });

    it("定員の無い見出しでも室場名を取り出す", () => {
      assert.deepEqual(
        parseHeading("2026(令和 8)年12月13日 (日)～  西新井文化ホール（舞台のみ） "),
        {
          startDate: "2026-12-13",
          roomName: "西新井文化ホール（舞台のみ）",
        }
      );
      assert.deepEqual(parseHeading("2026(令和 8)年12月13日 (日)～  スタジオA"), {
        startDate: "2026-12-13",
        roomName: "スタジオA",
      });
    });

    it("形式が違えば undefined", () => {
      assert.equal(parseHeading("ココキタ 施設詳細"), undefined);
    });
  });

  describe("formatKomaTime", () => {
    it("先頭ゼロを落として区切る", () => {
      assert.equal(formatKomaTime("09001145"), "9:00-11:45");
      assert.equal(formatKomaTime("19002045"), "19:00-20:45");
    });

    it("8 桁でなければ undefined", () => {
      assert.equal(formatKomaTime("0900"), undefined);
    });
  });

  describe("buildSlots", () => {
    it("行の位置から日付を、セルの位置からコマを決める（年跨ぎを含む）", () => {
      const slots = buildSlots(
        [
          page([
            {
              label: "12/30 (水)",
              cells: [{ text: "○", time: "09001145" }, ...cells("×", "×", "-")],
            },
            { label: "12/31 (木)", cells: cells("×", "×", "×", "×") },
            { label: "1/1 (金)", cells: cells("×", "×", "×", "×") },
          ]),
        ],
        target,
        "2026-12-30",
        "2027-01-01"
      );
      assert.equal(slots.length, 12);
      assert.deepEqual(slots[0], {
        roomName: "スタジオ1",
        date: "2026-12-30",
        division: "9:00-11:45",
        status: "○",
      });
      assert.deepEqual(slots[3]?.division, "18:00-20:45");
      assert.equal(slots[11]?.date, "2027-01-01");
    });

    it("休館の 1 セル行は全コマを休館にする", () => {
      const slots = buildSlots(
        [page([{ label: "12/30 (水)", cells: cells("休館") }])],
        target,
        "2026-12-30",
        "2026-12-30"
      );
      assert.deepEqual(
        slots.map((s) => [s.division, s.status]),
        target.komas.map((k) => [k, "休館"])
      );
    });

    it("保守の 1 セル行も全コマに広げる", () => {
      const slots = buildSlots(
        [page([{ label: "12/30 (水)", cells: cells("保守") }])],
        target,
        "2026-12-30",
        "2026-12-30"
      );
      assert.deepEqual(
        slots.map((s) => s.status),
        target.komas.map(() => "保守")
      );
    });

    it("[minDate, maxDate] の外は捨てる", () => {
      const slots = buildSlots(
        [
          page([
            { label: "12/30 (水)", cells: cells("×", "×", "×", "×") },
            { label: "12/31 (木)", cells: cells("×", "×", "×", "×") },
            { label: "1/1 (金)", cells: cells("-", "-", "-", "-") },
          ]),
        ],
        target,
        "2026-12-31",
        "2026-12-31"
      );
      assert.deepEqual([...new Set(slots.map((s) => s.date))], ["2026-12-31"]);
    });

    it("行の日付表示が連番とずれたら投げる", () => {
      assert.throws(
        () =>
          buildSlots(
            [page([{ label: "12/31 (木)", cells: cells("×", "×", "×", "×") }])],
            target,
            "2026-12-30",
            "2026-12-31"
          ),
        /日付表示/
      );
    });

    it("コマ数が想定と違えば投げる", () => {
      assert.throws(
        () =>
          buildSlots(
            [page([{ label: "12/30 (水)", cells: cells("×", "×", "×") }])],
            target,
            "2026-12-30",
            "2026-12-30"
          ),
        /コマ数/
      );
    });

    it("○ セルの時刻がコマ表と違えば投げる", () => {
      assert.throws(
        () =>
          buildSlots(
            [
              page([
                {
                  label: "12/30 (水)",
                  cells: [...cells("×"), { text: "○", time: "13001545" }, ...cells("×", "×")],
                },
              ]),
            ],
            target,
            "2026-12-30",
            "2026-12-30"
          ),
        /2 コマ目の時刻/
      );
    });

    it("表示中の室場が対象と違えば投げる", () => {
      assert.throws(
        () =>
          buildSlots(
            [{ heading: HEADING.replace("スタジオ1", "音楽スタジオ1"), rows: [] }],
            target,
            "2026-12-30",
            "2026-12-30"
          ),
        /室場/
      );
    });
  });
});
