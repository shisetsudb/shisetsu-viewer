import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";

import { getScraperTargets } from "@shisetsu-viewer/shared";

import { scraper as koutou } from "../tokyo-koutou/index.ts";
import { recordSlug } from "./captureFailure.ts";
import type { ScraperDefinition } from "./defineScraper.ts";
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

const koutouRanges = koutou.targets.filter(
  (t) => t.kind === "rooms" && t.facilityName === "森下文化センター"
);

const writeKoutou = (baseDir: string, phase: string, index: number, page?: number) => {
  const target = koutouRanges[index];
  assert.ok(target);
  const facility = koutou.facility(target);
  return writeTruncationRecord({
    municipality: koutou.municipality,
    facility,
    context: koutou.context?.(target) ?? {},
    maxPages: 31,
    truncations:
      page === undefined ? [] : [{ label: facility, page, phase: "goNext", message: "Timeout" }],
    baseDir,
    env: { SCRAPER_PHASE: phase, SCRAPER_SHARD: "5/11" },
  });
};

test("江東区の別の期間が打ち切りなしで成功しても、同じシャードの打ち切りの記録を消さない", async () => {
  const dir = await tmp();
  await writeKoutou(dir, "scrape", 0, 7);
  await writeKoutou(dir, "scrape", 1);
  assert.match(await report(dir), /森下文化センター \|  \| 7 \/ 31/);
});

test("江東区の別の期間だけを取り直せたやり直しでは、残りの期間の打ち切りを集計に残す", async () => {
  const dir = await tmp();
  await writeKoutou(path.join(dir, "truncations-scrape-x"), "scrape", 4, 7);
  await writeKoutou(path.join(dir, "truncations-retry-x"), "retry", 1);
  assert.match(await report(dir), /森下文化センター \|  \| 7 \/ 31/);
});

test("江東区の同じ期間を打ち切りなしで取り直せば、集計は空になる", async () => {
  const dir = await tmp();
  await writeKoutou(path.join(dir, "truncations-scrape-x"), "scrape", 4, 7);
  await writeKoutou(path.join(dir, "truncations-retry-x"), "retry", 4);
  assert.equal(await report(dir), "");
});

for (const municipality of getScraperTargets()) {
  test(`${municipality} の targets は記録のファイル名が重複せず、255 バイトに収まる`, async () => {
    const { scraper } = (await import(`../${municipality}/index.ts`)) as {
      scraper: ScraperDefinition<unknown, unknown>;
    };
    const slugs = scraper.targets.map((t) =>
      recordSlug(scraper.facility(t), scraper.context?.(t) ?? {})
    );
    assert.ok(slugs.length > 0);
    assert.deepEqual(
      slugs.filter((slug, i) => slugs.indexOf(slug) !== i),
      []
    );
    assert.deepEqual(
      slugs.filter((slug) => Buffer.byteLength(`${slug}.json`) > 255),
      []
    );
  });
}

const longRoom = "地域センター音楽練習室".repeat(15);

const writeLong = (baseDir: string, roomName: string, page: number) =>
  writeTruncationRecord({
    municipality: "tokyo-itabashi",
    facility: "地域センター",
    context: { roomName },
    maxPages: 31,
    truncations: [{ label: "地域センター", page, phase: "goNext", message: "Timeout" }],
    baseDir,
    env: { SCRAPER_PHASE: "scrape", SCRAPER_SHARD: "1/3" },
  });

test("497 バイトを超える名前の施設でも、末尾だけが違う記録を別々に書いて集計に載せる", async () => {
  const dir = await tmp();
  await writeLong(dir, `${longRoom}A`, 7);
  await writeLong(dir, `${longRoom}B`, 8);
  const files = await fs.readdir(path.join(dir, "tokyo-itabashi", "_truncations"));
  assert.equal(files.length, 2);
  for (const file of files) {
    assert.ok(Buffer.byteLength(file) <= 255);
    assert.match(file, /^地域センター-地域センター音楽練習室/);
    assert.doesNotMatch(file, /\uFFFD|write-failed/);
  }
  const md = await report(dir);
  assert.match(md, /7 \/ 31/);
  assert.match(md, /8 \/ 31/);
});

const blockedPath = (dir: string) =>
  path.join(dir, "tokyo-edogawa", "_truncations", "タワーホール船堀.json");

test("記録を書けなければ警告を出し、目印の記録に打ち切りと理由を残して集計に載せる", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const dir = await tmp();
  await fs.mkdir(blockedPath(dir), { recursive: true });
  await write(dir, "scrape", "8/8", "タワーホール船堀", 30);
  assert.match(
    String(warn.mock.calls[0]?.arguments[0]),
    /^\n::warning::.*タワーホール船堀.*EISDIR/
  );
  const md = await report(dir);
  assert.match(md, /30 \/ 375/);
  assert.match(md, /\| tokyo-edogawa \| タワーホール船堀 \| EISDIR/);
});

test("やり直しの打ち切りなしの記録を書けなくても、集計は空にならない", async (t) => {
  t.mock.method(console, "warn", () => {});
  const dir = await tmp();
  await fs.mkdir(blockedPath(dir), { recursive: true });
  await write(dir, "retry", "8/8", "タワーホール船堀");
  assert.match(await report(dir), /\| tokyo-edogawa \| タワーホール船堀 \| EISDIR/);
});

test("目印も書けなければ error を出し、テストは落とさない", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const dir = await tmp();
  await fs.writeFile(path.join(dir, "tokyo-edogawa"), "");
  await write(dir, "scrape", "8/8", "タワーホール船堀", 30);
  assert.match(String(warn.mock.calls[1]?.arguments[0]), /^\n::error::.*タワーホール船堀/);
});

for (const [name, body] of [
  ["空のファイル", ""],
  ["書きかけの JSON", '{"municipality":'],
  ["truncations の無い JSON", "null"],
] as const) {
  test(`${name}は読み飛ばさず、読めない記録として集計に載せる`, async () => {
    const dir = await tmp();
    await fs.writeFile(path.join(dir, "壊れた記録.json"), body);
    assert.match(await report(dir), /\| 不明 \| 壊れた記録\.json \| 記録を読めません/);
  });
}
