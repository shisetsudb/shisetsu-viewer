import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";

import { readTruncationRecords, writeTruncationRecord } from "./truncationRecord.ts";

const tmp = () => fs.mkdtemp(path.join(os.tmpdir(), "truncationrecord-"));

const write = (baseDir: string, phase: string, shard: string, facility: string, page?: number) =>
  writeTruncationRecord({
    municipality: "tokyo-edogawa",
    facility,
    context: {},
    maxPages: 375,
    truncations:
      page === undefined ? [] : [{ label: facility, page, phase: "goNext", message: "Timeout" }],
    baseDir,
    env: { SCRAPER_PHASE: phase, SCRAPER_SHARD: shard },
  });

async function report(dir: string): Promise<string> {
  const out = path.join(await tmp(), "report.md");
  const script = path.join(import.meta.dirname, "../scripts/truncationReport.ts");
  await promisify(execFile)(process.execPath, [script, dir, out]);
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
  assert.match(await report(dir), /\| タワーホール船堀 \|  \| 30 \/ 375 \|/);
});

test("やり直しでは打ち切りが無くても記録を書き、初回は書かない", async () => {
  const dir = await tmp();
  await write(dir, "scrape", "8/8", "初回");
  await write(dir, "retry", "8/8", "一回目");
  await write(dir, "retry2", "8/8", "二回目");
  const records = await readTruncationRecords(dir);
  assert.deepEqual(records.map((r) => r.facility).sort(), ["一回目", "二回目"].sort());
});

test("やり直しがテストを実行せずに落ちて記録を残さなければ、初回の記録を集計に載せる", async () => {
  const dir = await tmp();
  await write(dir, "scrape", "8/8", "タワーホール船堀", 30);
  await fs.mkdir(path.join(dir, "truncations-retry-tokyo-edogawa-8-8"));
  assert.match(await report(dir), /30 \/ 375/);
});

test("やり直しで打ち切りが無くなれば集計は空になる", async () => {
  const dir = await tmp();
  await write(path.join(dir, "truncations-scrape-x"), "scrape", "8/8", "タワーホール船堀", 30);
  await write(path.join(dir, "truncations-retry-x"), "retry", "8/8", "タワーホール船堀");
  assert.equal(await report(dir), "");
});

test("artifact が複数で名前のディレクトリに分かれても、同名の記録を区別してすべて集計する", async () => {
  const dir = await tmp();
  const sub = (name: string) => path.join(dir, name);
  await write(sub("truncations-scrape-tokyo-edogawa-8-8"), "scrape", "8/8", "タワーホール船堀", 30);
  await write(sub("truncations-retry-tokyo-edogawa-8-8"), "retry", "8/8", "タワーホール船堀", 40);
  await write(sub("truncations-scrape-tokyo-edogawa-1-8"), "scrape", "1/8", "葛西区民館", 5);
  const md = await report(dir);
  assert.match(md, /タワーホール船堀 \|  \| 40 \/ 375/);
  assert.match(md, /葛西区民館 \|  \| 5 \/ 375/);
  assert.doesNotMatch(md, /30 \/ 375/);
});

test("artifact が 0 件でディレクトリが無ければ空のレポートを書く", async () => {
  assert.equal(await report(path.join(await tmp(), "none")), "");
});
