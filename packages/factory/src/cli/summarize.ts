// GH_TOKEN と GH_REPO が要る（手元では gh の認証とカレントリポジトリで代わる）
import fs from "node:fs";
import { parseArgs } from "node:util";

import { gh, ghJson } from "../gh.ts";
import { readRecords } from "../readRecords.ts";
import { buildRunSummary, parseFailureRecord, parseSkipRecord } from "../runSummary.ts";
import type { JobInfo } from "../types.ts";

const { values } = parseArgs({
  options: {
    "run-id": { type: "string" },
    "failures-dir": { type: "string" },
    "skips-dir": { type: "string" },
    out: { type: "string" },
  },
});
const runId = values["run-id"];
const failuresDir = values["failures-dir"];
const skipsDir = values["skips-dir"];
const out = values.out;
if (!runId || !failuresDir || !out) {
  console.error(
    "usage: summarize.ts --run-id <id> --failures-dir <dir> [--skips-dir <dir>] --out <file>"
  );
  process.exit(2);
}

const run = ghJson<{ html_url: string; created_at: string }>([
  "api",
  `repos/{owner}/{repo}/actions/runs/${runId}`,
]);
const jobs = gh([
  "api",
  "--paginate",
  `repos/{owner}/{repo}/actions/runs/${runId}/jobs?per_page=100`,
  "--jq",
  ".jobs[] | {name, conclusion}",
])
  .split("\n")
  .filter((line) => line.trim() !== "")
  .map((line) => JSON.parse(line) as JobInfo);

const summary = buildRunSummary(
  { runId: Number(runId), runUrl: run.html_url, createdAt: run.created_at },
  jobs,
  readRecords(failuresDir, parseFailureRecord),
  skipsDir ? readRecords(skipsDir, parseSkipRecord) : []
);
fs.writeFileSync(out, `${JSON.stringify(summary, null, 2)}\n`);

const stepSummary = process.env["GITHUB_STEP_SUMMARY"];
if (stepSummary) {
  const rows = summary.municipalities.map(
    (m) => `| ${m.municipality} | ${m.status} | ${m.failedFacilities.join("、")} |`
  );
  fs.appendFileSync(
    stepSummary,
    [
      "## 自治体別の結果",
      "",
      "| 自治体 | 状態 | 失敗・スキップ施設 |",
      "|---|---|---|",
      ...rows,
      "",
    ].join("\n")
  );
}
console.log(JSON.stringify(summary));
