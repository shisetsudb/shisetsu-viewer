import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  getReservationSystem,
  resolveInstitutionRule,
  type Building,
  type Institution,
} from "@shisetsu-viewer/shared";

const dataRoot = fileURLToPath(new URL("../data", import.meta.url));

function readAll<T>(dir: string): T[] {
  return readdirSync(join(dataRoot, dir))
    .filter((f) => f.endsWith(".json"))
    .flatMap((f) => JSON.parse(readFileSync(join(dataRoot, dir, f), "utf8")) as T[]);
}

// 規則の出典と突き合わせて同じ日程だと確かめた lottery_period の表記。
const VERIFIED_LOTTERY_PERIODS: Readonly<Record<string, readonly string[]>> = {
  "tokyo-bunkyo": ["3ヵ月前20日-月末", "2ヵ月前8日から先着(抽選は町会等のみ3ヵ月前20日-月末)"],
  "tokyo-ota": ["4ヶ月前16日-末日抽選、3ヶ月前9日から先着"],
  "tokyo-chuo": [
    "2か月前1日-10日にシステムで抽選、2か月前12日に結果発表",
    "6か月前1日に会館で抽選会",
  ],
  "tokyo-meguro": ["4ヶ月前1日-末日抽選、3ヶ月前5日から先着"],
  "tokyo-setagaya": [""],
  "kanagawa-kawasaki": ["4ヶ月前17-23日にふれあいネットで抽選申込、24日抽選、29日から随時"],
};

describe("予約サイクルの適用範囲", () => {
  const buildings = new Map(readAll<Building>("buildings").map((b) => [b.id, b]));
  const institutions = readAll<Institution>("institutions");

  it("表を出す部屋は、施設マスタの抽選期間が規則と同じだと確かめてある", () => {
    const unverified = institutions.flatMap((institution) => {
      const building = buildings.get(institution.building_id);
      const system = building?.reservation_system
        ? getReservationSystem(building.reservation_system)
        : undefined;
      if (!system || !resolveInstitutionRule(system.reservationCycle, institution)) return [];
      return VERIFIED_LOTTERY_PERIODS[system.key]?.includes(institution.lottery_period)
        ? []
        : [
            `${system.key} ${institution.id} ${building?.name}/${institution.institution}: ${institution.lottery_period}`,
          ];
    });
    assert.deepEqual(
      unverified,
      [],
      "registry の byInstitution で null にするか、日程を確かめて VERIFIED_LOTTERY_PERIODS に足す"
    );
  });
});
