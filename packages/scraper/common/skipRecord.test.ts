import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { writeSkipRecord } from "./skipRecord.ts";

test("scrape アクションが渡したフェーズとシャードを記録に書く", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "skiprecord-"));
  await writeSkipRecord({
    municipality: "tokyo-ota",
    facility: "池上文化センター",
    context: {},
    reason: "within site maintenance window (2:00-5:00 JST)",
    baseDir,
    env: { SCRAPER_PHASE: "retry", SCRAPER_SHARD: "2/3" },
    now: () => new Date("2026-12-06T17:15:00Z"),
  });
  const json = JSON.parse(
    await fs.readFile(path.join(baseDir, "tokyo-ota", "_skips", "池上文化センター.json"), "utf8")
  );
  assert.deepEqual(json, {
    municipality: "tokyo-ota",
    facility: "池上文化センター",
    reason: "within site maintenance window (2:00-5:00 JST)",
    phase: "retry",
    shard: "2/3",
    capturedAt: "2026-12-06T17:15:00.000Z",
  });
});

test("手元の実行のようにフェーズとシャードが無ければ null を書く", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "skiprecord-"));
  await writeSkipRecord({
    municipality: "tokyo-ota",
    facility: "池上文化センター",
    context: {},
    reason: "r",
    baseDir,
    env: {},
  });
  const json = JSON.parse(
    await fs.readFile(path.join(baseDir, "tokyo-ota", "_skips", "池上文化センター.json"), "utf8")
  );
  assert.equal(json.phase, null);
  assert.equal(json.shard, null);
});
