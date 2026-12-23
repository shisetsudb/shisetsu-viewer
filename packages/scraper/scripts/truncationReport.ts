import fs from "node:fs";

import { readTruncationRecords } from "../common/truncationRecord.ts";
import { buildTruncationReport, type ShardRef } from "../common/truncationReport.ts";

const [dir, retriedJson, retriedTwiceJson, out] = process.argv.slice(2);
if (!dir || !retriedJson || !retriedTwiceJson || !out) {
  console.error(
    "usage: node scripts/truncationReport.ts <artifacts-dir> <retried-shards-json> <retried-twice-shards-json> <out>"
  );
  process.exit(2);
}

const records = await readTruncationRecords(dir);
const retried = JSON.parse(retriedJson) as ShardRef[];
const retriedTwice = JSON.parse(retriedTwiceJson) as ShardRef[];
fs.writeFileSync(out, buildTruncationReport(records, retried, retriedTwice) ?? "");
