import fs from "fs/promises";

import { getMunicipalityKeyByScraperTarget, getScraperTargets } from "@shisetsu-viewer/shared";

import { writeTruncationRecord } from "../common/truncationRecord.ts";
import { fetchInstitutionKeyMap, upsertReservations } from "./backend/api.ts";
import { loadExcludedRooms, unjudgedKeys } from "./backend/excludedRooms.ts";
import { buildReservationRows } from "./backend/transform.ts";
import type { FileData } from "./backend/types.ts";

const allTargets = getScraperTargets();
const filterArg = process.argv[2];
const targets = filterArg ? allTargets.filter((t) => t === filterArg) : allTargets;
const title = `update reservations`;

console.time(title);

for (const target of targets) {
  const dir = `test-results/${target}`;
  let files: string[];
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    files = entries.filter((e) => e.isFile() && e.name.endsWith(".json")).map((e) => e.name);
  } catch {
    console.warn(`Directory ${dir} does not exist.`);
    continue;
  }
  const fileData = await Promise.all(
    files.map(async (file) => {
      const contents = await fs.readFile(`${dir}/${file}`, "utf-8");
      return JSON.parse(contents) as FileData;
    })
  );

  // tokyo-kita-genkiplaza のような追加 target があるので、"-" 分割で自治体を求めない。
  const municipality = getMunicipalityKeyByScraperTarget(target);
  if (municipality === undefined) {
    throw new Error(`registry に scraper target=${target} の自治体がありません`);
  }

  const keyMap = await fetchInstitutionKeyMap(municipality, target);
  const { rows, unmatchedKeys } = buildReservationRows(fileData, keyMap);
  const reportable = unjudgedKeys(unmatchedKeys, await loadExcludedRooms(target));
  if (reportable.length > 0) {
    console.warn(`${target}: unmatched facility keys: ${reportable.join(", ")}`);
    // 失敗させない。照合できた部屋の予約は保存したいうえ、ジョブが落ちると scrape の retry まで走る
    await writeTruncationRecord({
      municipality: target,
      facility: "施設マスタとの照合",
      context: {},
      truncations: [],
      unmatchedKeys: reportable,
    });
  }
  console.log(`${target}: total: ${rows.length}`);

  const runId = process.env["GITHUB_RUN_ID"] ?? new Date().toISOString();
  const written = await upsertReservations(rows, target, municipality, runId);
  console.log(`${target}: rows_written: ${written}`);
}

console.timeEnd(title);
