import fs from "node:fs";

import { readTruncationRecords } from "../common/truncationRecord.ts";
import { buildTruncationReport } from "../common/truncationReport.ts";

const [dir, out] = process.argv.slice(2);
if (!dir || !out) {
  console.error("usage: node scripts/truncationReport.ts <artifacts-dir> <out>");
  process.exit(2);
}

fs.writeFileSync(out, buildTruncationReport(await readTruncationRecords(dir)) ?? "");
