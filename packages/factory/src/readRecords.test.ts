import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { readRecords } from "./readRecords.ts";
import { parseSkipRecord } from "./runSummary.ts";

function write(root: string, rel: string, value: unknown): void {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(value));
}

const otaSkip = {
  municipality: "tokyo-ota",
  facility: "池上文化センター",
  reason: "r",
  phase: "scrape",
  shard: "1/3",
};

test("artifact が 1 つだけで名前のディレクトリが無く展開されてもスキップ記録を読む", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "skips-"));
  write(root, "tokyo-ota/_skips/池上文化センター.json", otaSkip);
  assert.deepEqual(readRecords(root, parseSkipRecord), [
    { municipality: "tokyo-ota", facility: "池上文化センター", phase: "scrape", shard: "1/3" },
  ]);
});

test("artifact が複数で名前ごとのディレクトリに展開されても、同じ slug の記録を両方読む", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "skips-"));
  write(root, "skips-scrape-tokyo-ota-1-3/池上文化センター.json", otaSkip);
  write(root, "skips-retry-tokyo-ota-1-3/池上文化センター.json", { ...otaSkip, phase: "retry" });
  write(root, "skips-scrape-tokyo-katsushika-2-2/池上文化センター.json", {
    ...otaSkip,
    municipality: "tokyo-katsushika",
    shard: "2/2",
  });
  const got = readRecords(root, parseSkipRecord).sort((a, b) =>
    `${a.municipality}${a.phase}`.localeCompare(`${b.municipality}${b.phase}`)
  );
  assert.deepEqual(got, [
    {
      municipality: "tokyo-katsushika",
      facility: "池上文化センター",
      phase: "scrape",
      shard: "2/2",
    },
    { municipality: "tokyo-ota", facility: "池上文化センター", phase: "retry", shard: "1/3" },
    { municipality: "tokyo-ota", facility: "池上文化センター", phase: "scrape", shard: "1/3" },
  ]);
});

test("ディレクトリが無ければ空、壊れた JSON と .json 以外は読み飛ばす", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "skips-"));
  assert.deepEqual(readRecords(path.join(root, "missing"), parseSkipRecord), []);
  fs.writeFileSync(path.join(root, "broken.json"), "{");
  fs.writeFileSync(path.join(root, "note.txt"), JSON.stringify(otaSkip));
  assert.deepEqual(readRecords(root, parseSkipRecord), []);
});
