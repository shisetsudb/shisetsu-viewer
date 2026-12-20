import fs from "node:fs";
import path from "node:path";

import { checkEntrance } from "../common/entranceCheck.ts";

const [municipality] = process.argv.slice(2);
if (!municipality) {
  console.error("usage: node scripts/checkEntrance.ts <municipality>");
  process.exit(2);
}
const record = await checkEntrance(municipality);
if (record) {
  const dir = path.join("test-results", municipality, "_failures");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "_entrance.json"), `${JSON.stringify(record, null, 2)}\n`);
  console.log(`::error::${municipality} の入口につながらないため、この runner での取得をやめます`);
  process.exitCode = 1;
}
