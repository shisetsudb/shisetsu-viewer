import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  MUNICIPALITIES,
  MUNICIPALITY_KEYS,
  RESERVATION_SYSTEMS,
  getMunicipalityBySlug,
  getMunicipalityKeyByScraperTarget,
  getPrimaryReservationSystem,
  getReservationLabels,
  getReservationSystem,
  getScraperTargets,
  type ReservationSystemConfig,
} from "./registry.ts";

describe("registry", () => {
  describe("divisionBands", () => {
    const systems = Object.values<ReservationSystemConfig>(RESERVATION_SYSTEMS);

    it("ラベルのある DIVISION_n を、どれかの時間帯にすべて割り当てている", () => {
      for (const { key, reservationDivision, divisionBands } of systems) {
        const labelled = Object.keys(reservationDivision).filter((d) => /DIVISION_\d+$/.test(d));
        const assigned = new Set<string>(Object.values(divisionBands ?? {}).flat());
        assert.deepEqual([...assigned].sort(), labelled.sort(), key);
      }
    });

    it("時刻のラベルは、開始が 12 時より前なら午前、17 時より前なら午後、以降は夜間", () => {
      for (const { key, reservationDivision, divisionBands } of systems) {
        for (const [band, divisions] of Object.entries(divisionBands ?? {})) {
          for (const division of divisions) {
            const hour = /^(\d{1,2})[:時]/.exec(reservationDivision[division] ?? "")?.[1];
            if (!hour) continue;
            const expected =
              Number(hour) < 12 ? "morning" : Number(hour) < 17 ? "afternoon" : "evening";
            assert.equal(band, expected, `${key} ${division}`);
          }
        }
      }
    });
  });

  describe("getMunicipalityBySlug", () => {
    it("returns the config for a known slug", () => {
      const result = getMunicipalityBySlug("arakawa");
      assert.ok(result);
      assert.equal(result.label, "荒川区");
    });

    it("returns undefined for unknown slug", () => {
      assert.equal(getMunicipalityBySlug("unknown"), undefined);
    });
  });

  describe("getScraperTargets", () => {
    it("自治体単位の target を、取得していない杉並区・中野区を除いてすべて含む", () => {
      const scraperTargets = getScraperTargets();
      for (const { prefecture, slug } of Object.values(MUNICIPALITIES)) {
        const target = `${prefecture}-${slug}`;
        if (target === "tokyo-suginami" || target === "tokyo-nakano") continue;
        assert.ok(scraperTargets.includes(target), `${target} が含まれていません`);
      }
    });

    it("重複を含まない", () => {
      const targets = getScraperTargets();
      assert.equal(new Set(targets).size, targets.length);
    });

    it("取得していない予約システムを含まない", () => {
      const targets = getScraperTargets();
      assert.equal(targets.includes("tokyo-suginami"), false);
      assert.equal(targets.includes("tokyo-nakano"), false);
    });

    it("杉並区は区の予約システムではなく杉並公会堂の予約システムを含む", () => {
      assert.ok(getScraperTargets().includes("tokyo-suginami-koukaidou"));
    });
  });

  describe("getMunicipalityKeyByScraperTarget", () => {
    it("自治体そのものの target からキーを返す", () => {
      assert.equal(getMunicipalityKeyByScraperTarget("tokyo-kita"), "MUNICIPALITY_KITA");
    });

    it("追加の予約システムの target から親の自治体のキーを返す", () => {
      assert.equal(getMunicipalityKeyByScraperTarget("tokyo-kita-cocokita"), "MUNICIPALITY_KITA");
    });

    it("未知の target には undefined を返す", () => {
      assert.equal(getMunicipalityKeyByScraperTarget("tokyo-unknown"), undefined);
    });

    it("自治体名の前方一致では解決しない", () => {
      assert.equal(getMunicipalityKeyByScraperTarget("tokyo-kit"), undefined);
    });
  });

  describe("RESERVATION_SYSTEMS", () => {
    const systems = Object.entries<ReservationSystemConfig>(RESERVATION_SYSTEMS);

    it("key がオブジェクトのキーと一致している", () => {
      for (const [key, system] of systems) {
        assert.equal(system.key, key);
      }
    });

    it("key が自治体の target か、その後ろに名前を足したものになっている", () => {
      for (const [key, system] of systems) {
        const { prefecture, slug } = MUNICIPALITIES[system.municipality];
        const base = `${prefecture}-${slug}`;
        assert.ok(key === base || key.startsWith(`${base}-`), `${key} が ${base} で始まりません`);
      }
    });

    it("自治体の target と同名の予約システムがある", () => {
      for (const key of MUNICIPALITY_KEYS) {
        const { prefecture, slug } = MUNICIPALITIES[key];
        assert.equal(getReservationSystem(`${prefecture}-${slug}`)?.municipality, key);
      }
    });

    it("reservationExcluded の自治体だけが、取得している予約システムを持たない", () => {
      for (const key of MUNICIPALITY_KEYS) {
        const scraped = systems.some(([, s]) => s.municipality === key && s.scraped);
        assert.equal(scraped, !MUNICIPALITIES[key].reservationExcluded, key);
      }
    });

    it("ラベルのキーが区分・状態・料金それぞれの enum の値になっている", () => {
      for (const [key, system] of systems) {
        for (const k of Object.keys(system.reservationStatus)) {
          assert.match(k, /^RESERVATION_STATUS_/, key);
        }
        for (const k of Object.keys(system.reservationDivision)) {
          assert.match(k, /^RESERVATION_DIVISION_/, key);
        }
        for (const k of Object.keys(system.feeDivision)) {
          assert.match(k, /^FEE_DIVISION_/, key);
        }
      }
    });

    it("url が https で始まる", () => {
      for (const [key, system] of systems) {
        assert.match(system.url, /^https:\/\//, key);
      }
    });
  });

  describe("getReservationSystem", () => {
    it("Object のプロトタイプの名前では解決しない", () => {
      assert.equal(getReservationSystem("toString"), undefined);
    });
  });

  describe("getPrimaryReservationSystem", () => {
    it("自治体と同名の予約システムを返す", () => {
      assert.equal(getPrimaryReservationSystem("MUNICIPALITY_KITA")?.key, "tokyo-kita");
    });

    it("未知の自治体や Object のプロトタイプの名前には undefined を返す", () => {
      assert.equal(getPrimaryReservationSystem("MUNICIPALITY_UNKNOWN"), undefined);
      assert.equal(getPrimaryReservationSystem("toString"), undefined);
    });
  });

  describe("getReservationLabels", () => {
    it("予約システムのラベルを返す", () => {
      assert.equal(
        getReservationLabels("tokyo-kita-cocokita", "MUNICIPALITY_KITA")?.reservationDivision[
          "RESERVATION_DIVISION_MORNING"
        ],
        "9:00-11:45"
      );
    });

    it("予約システムが無いか未知なら、自治体と同名の予約システムのラベルを返す", () => {
      const kita = RESERVATION_SYSTEMS["tokyo-kita"];
      assert.equal(getReservationLabels(null, "MUNICIPALITY_KITA"), kita);
      assert.equal(getReservationLabels("tokyo-unknown", "MUNICIPALITY_KITA"), kita);
    });
  });
});
