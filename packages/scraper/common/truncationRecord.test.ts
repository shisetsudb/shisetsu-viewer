import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";

import { readTruncationRecords, writeTruncationRecord } from "./truncationRecord.ts";

const tmp = () => fs.mkdtemp(path.join(os.tmpdir(), "truncationrecord-"));

const write = (baseDir: string, phase: string, shard: string, facility: string, page: number) =>
  writeTruncationRecord({
    municipality: "tokyo-edogawa",
    facility,
    context: {},
    maxPages: 375,
    truncations: [{ label: facility, page, phase: "goNext", message: "Timeout" }],
    baseDir,
    env: { SCRAPER_PHASE: phase, SCRAPER_SHARD: shard },
  });

async function report(dir: string, retried: unknown[]): Promise<string> {
  const out = path.join(await tmp(), "report.md");
  const script = path.join(import.meta.dirname, "../scripts/truncationReport.ts");
  await promisify(execFile)(process.execPath, [script, dir, JSON.stringify(retried), "[]", out]);
  return fs.readFile(out, "utf8");
}

test("scrape アクションが渡したフェーズとシャードを記録に書く", async () => {
  const dir = await tmp();
  await write(dir, "retry", "8/8", "タワーホール船堀", 30);
  const [record] = await readTruncationRecords(dir);
  assert.equal(record?.phase, "retry");
  assert.equal(record?.shard, "8/8");
});

test("artifact が 1 つで直下に展開されても集計に載せる", async () => {
  const dir = await tmp();
  await write(dir, "scrape", "8/8", "タワーホール船堀", 30);
  assert.match(await report(dir, []), /\| タワーホール船堀 \|  \| 30 \/ 375 \|/);
});

test("artifact が 1 つで直下に展開されても、やり直したシャードの古い記録は捨てる", async () => {
  const dir = await tmp();
  await write(dir, "scrape", "8/8", "タワーホール船堀", 30);
  const retried = [{ municipality: "tokyo-edogawa", shardIndex: "8", shardTotal: "8" }];
  assert.equal(await report(dir, retried), "");
});

test("artifact が複数で名前のディレクトリに分かれても、同名の記録を区別してすべて集計する", async () => {
  const dir = await tmp();
  const sub = (name: string) => path.join(dir, name);
  await write(sub("truncations-scrape-tokyo-edogawa-8-8"), "scrape", "8/8", "タワーホール船堀", 30);
  await write(sub("truncations-retry-tokyo-edogawa-8-8"), "retry", "8/8", "タワーホール船堀", 40);
  await write(sub("truncations-scrape-tokyo-edogawa-1-8"), "scrape", "1/8", "葛西区民館", 5);
  const retried = [{ municipality: "tokyo-edogawa", shardIndex: "8", shardTotal: "8" }];
  const md = await report(dir, retried);
  assert.match(md, /タワーホール船堀 \|  \| 40 \/ 375/);
  assert.match(md, /葛西区民館 \|  \| 5 \/ 375/);
  assert.doesNotMatch(md, /30 \/ 375/);
});

test("artifact が 0 件でディレクトリが無ければ空のレポートを書く", async () => {
  assert.equal(await report(path.join(await tmp(), "none"), []), "");
});
