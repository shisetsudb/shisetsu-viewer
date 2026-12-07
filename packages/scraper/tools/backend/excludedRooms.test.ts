import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

import { loadExcludedRooms, unjudgedKeys } from "./excludedRooms.ts";

async function tempDir(files: Record<string, string>): Promise<URL> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "excluded-rooms-"));
  for (const [name, contents] of Object.entries(files)) {
    await fs.writeFile(path.join(dir, name), contents);
  }
  return pathToFileURL(`${dir}/`);
}

test("除外リストに無い照合できないキーだけを返す", () => {
  const excluded = new Set(["会館A-和室"]);
  assert.deepEqual(unjudgedKeys(["会館A-和室", "会館A-新しい部屋"], excluded), [
    "会館A-新しい部屋",
  ]);
});

test("target の除外リストを読む", async () => {
  const dir = await tempDir({ "tokyo-kita.json": JSON.stringify(["会館A-和室"]) });
  assert.deepEqual([...(await loadExcludedRooms("tokyo-kita", dir))], ["会館A-和室"]);
});

test("除外リストが無い target は空として扱う", async () => {
  const dir = await tempDir({});
  assert.equal((await loadExcludedRooms("tokyo-kita", dir)).size, 0);
});

test("除外リストが文字列の配列でなければ失敗する", async () => {
  const dir = await tempDir({ "tokyo-kita.json": JSON.stringify({ keys: [] }) });
  await assert.rejects(loadExcludedRooms("tokyo-kita", dir), /施設キーの配列/);
});

test("リポジトリの除外リストはすべて読める", async () => {
  const dir = new URL("../../data/excluded-rooms/", import.meta.url);
  for (const name of await fs.readdir(dir)) {
    await loadExcludedRooms(path.basename(name, ".json"));
  }
});
