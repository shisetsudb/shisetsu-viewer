import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  MUNICIPALITIES,
  getAllMunicipalityTargets,
  getReservationLabels,
  getScraperTargets,
  type MunicipalityConfig,
} from "@shisetsu-viewer/shared";

// YAML / Markdown など TS から registry を参照できない消費箇所は、ここで一致を強制する

const scraperRoot = fileURLToPath(new URL("..", import.meta.url));
const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

function extractMunicipalityOptions(workflowPath: string): string[] {
  const lines = readFileSync(workflowPath, "utf8").split("\n");
  const muniIdx = lines.findIndex((l) => /^\s+municipality:\s*$/.test(l));
  assert.ok(muniIdx >= 0, `${workflowPath}: municipality input が見つかりません`);

  let optIdx = -1;
  for (let i = muniIdx + 1; i <= muniIdx + 6 && i < lines.length; i++) {
    if (/^\s+options:\s*$/.test(lines[i] ?? "")) {
      optIdx = i;
      break;
    }
  }
  assert.ok(optIdx >= 0, `${workflowPath}: municipality input に options がありません`);

  const options: string[] = [];
  for (let i = optIdx + 1; i < lines.length; i++) {
    const match = (lines[i] ?? "").match(/^\s+-\s+(\S+)\s*$/);
    const value = match?.[1];
    if (value === undefined) break;
    options.push(value);
  }
  return options;
}

function readData<T>(dir: string, file: string): T[] {
  return JSON.parse(readFileSync(join(scraperRoot, "data", dir, file), "utf8")) as T[];
}

function jsonFiles(dir: string): string[] {
  return readdirSync(join(scraperRoot, "data", dir)).filter((f) => f.endsWith(".json"));
}

function sorted(values: readonly string[]): string[] {
  return [...values].sort();
}

describe("registry drift", () => {
  it("scraper.yml の choice が getScraperTargets() + all と一致している", () => {
    const options = extractMunicipalityOptions(join(repoRoot, ".github/workflows/scraper.yml"));
    assert.deepEqual(sorted(options), sorted([...getScraperTargets(), "all"]));
  });

  it("database.yml の choice が getAllMunicipalityTargets() + all と一致している", () => {
    const options = extractMunicipalityOptions(join(repoRoot, ".github/workflows/database.yml"));
    assert.deepEqual(sorted(options), sorted([...getAllMunicipalityTargets(), "all"]));
  });

  it("README の対応地区が registry の label 一覧と一致している", () => {
    const readme = readFileSync(join(repoRoot, "README.md"), "utf8");
    const section = readme.split("## 対応地区")[1]?.split("\n## ")[0] ?? "";
    const listed = section
      .split("\n")
      .map((line) => line.match(/^-\s+([^（\s]+)/)?.[1])
      .filter((label): label is string => label !== undefined);
    const labels = Object.values<MunicipalityConfig>(MUNICIPALITIES).map((m) => m.label);
    assert.deepEqual(sorted(listed), sorted(labels));
  });

  it("スクレイパーディレクトリが getScraperTargets() と一致している", () => {
    const dirs = readdirSync(scraperRoot, { withFileTypes: true })
      .filter(
        (entry) => entry.isDirectory() && existsSync(join(scraperRoot, entry.name, "index.test.ts"))
      )
      .map((entry) => entry.name);
    assert.deepEqual(sorted(dirs), sorted(getScraperTargets()));
  });

  it("全自治体の施設 JSON (data/{buildings,institutions}/<target>.json) が存在している", () => {
    for (const target of getAllMunicipalityTargets()) {
      for (const dir of ["buildings", "institutions"]) {
        assert.ok(
          existsSync(join(scraperRoot, "data", dir, `${target}.json`)),
          `data/${dir}/${target}.json がありません`
        );
      }
    }
  });

  it("施設 JSON の料金区分がすべて registry の feeDivision にラベルを持っている", () => {
    type Building = { id: string; municipality: string; reservation_system: string | null };
    type Institution = {
      institution: string;
      building_id: string;
      fee_divisions: string[];
      weekday_usage_fee: { division: string }[];
      holiday_usage_fee: { division: string }[];
    };
    const buildings = new Map(
      jsonFiles("buildings").flatMap((f) =>
        readData<Building>("buildings", f).map((b) => [b.id, b])
      )
    );

    const missing: string[] = [];
    for (const file of jsonFiles("institutions")) {
      for (const room of readData<Institution>("institutions", file)) {
        const building = buildings.get(room.building_id);
        assert.ok(building, `${file}: ${room.institution} の建物がありません`);
        const labels = getReservationLabels(building.reservation_system, building.municipality);
        const divisions = new Set([
          ...room.fee_divisions,
          ...room.weekday_usage_fee.map((f) => f.division),
          ...room.holiday_usage_fee.map((f) => f.division),
        ]);
        for (const division of divisions) {
          if (!labels?.feeDivision[division])
            missing.push(`${file}: ${room.institution} ${division}`);
        }
      }
    }
    assert.deepEqual(missing, []);
  });
});
