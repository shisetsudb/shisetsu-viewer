import assert from "node:assert/strict";
import { test } from "node:test";

import type { TruncationRecord } from "./truncationRecord.ts";
import { buildTruncationReport } from "./truncationReport.ts";

function collected(
  phase: string | null,
  municipality: string,
  shardIndex: string,
  label: string
): TruncationRecord {
  return {
    municipality,
    facility: label,
    context: {},
    maxPages: 31,
    truncations: [
      { label, page: 12, phase: "goNext", message: "Timeout 15000ms exceeded.\nCall log:" },
    ],
    missingRooms: [],
    unmatchedKeys: [],
    phase,
    shard: phase === null ? null : `${shardIndex}/3`,
    capturedAt: "2026-10-23T00:00:00.000Z",
  };
}

const koutouAt = (phase: string, page: number): TruncationRecord => {
  const record = collected(phase, "tokyo-koutou", "1", "大原");
  return { ...record, truncations: record.truncations.map((t) => ({ ...t, page })) };
};

const clean = (record: TruncationRecord): TruncationRecord => ({ ...record, truncations: [] });

const labels = (report: string | null, pattern: RegExp): string[] =>
  [...(report ?? "").matchAll(pattern)].map((m) => m[0]).sort();

test("打ち切りが無ければ null を返す", () => {
  assert.equal(buildTruncationReport([]), null);
});

test("位置を maxPages 付きで、エラーを 1 行目だけ表に出す", () => {
  const report = buildTruncationReport([collected("scrape", "tokyo-bunkyo", "1", "大原")]);
  assert.match(
    report ?? "",
    /\| tokyo-bunkyo \| 大原 \|  \| 12 \/ 31 \| goNext \| Timeout 15000ms exceeded\. \|/
  );
  assert.doesNotMatch(report ?? "", /Call log/);
});

test("やり直しで取り直した施設は、最後のフェーズの記録だけを使う", () => {
  const report = buildTruncationReport([
    koutouAt("scrape", 1),
    koutouAt("retry2", 3),
    koutouAt("retry", 2),
  ]);
  assert.deepEqual(labels(report, /\d+ \/ 31/g), ["3 / 31"]);
});

test("やり直しで打ち切りが無くなった施設は載せない", () => {
  const record = collected("scrape", "tokyo-koutou", "1", "大原");
  assert.equal(buildTruncationReport([record, clean({ ...record, phase: "retry" })]), null);
});

test("やり直しで取り直せなかった施設は、前のフェーズの記録を残す", () => {
  const report = buildTruncationReport([
    collected("scrape", "tokyo-koutou", "1", "施設A"),
    collected("scrape", "tokyo-koutou", "1", "施設B"),
    clean(collected("retry", "tokyo-koutou", "1", "施設B")),
  ]);
  assert.deepEqual(labels(report, /施設[AB]/g), ["施設A"]);
});

test("別のシャードと別の部屋の記録は、やり直しで取り直した扱いにしない", () => {
  const record = collected("scrape", "tokyo-koutou", "1", "大原");
  const report = buildTruncationReport([
    record,
    clean(collected("retry", "tokyo-koutou", "2", "大原")),
    clean({ ...record, phase: "retry", context: { roomName: "ホール" } }),
  ]);
  assert.match(report ?? "", /大原/);
});

test("フェーズの分からない記録は捨てない", () => {
  const report = buildTruncationReport([
    collected(null, "tokyo-koutou", "1", "不明"),
    clean({ ...collected("retry", "tokyo-koutou", "1", "不明"), shard: null }),
  ]);
  assert.match(report ?? "", /不明/);
});

test("表のセルを壊さないようバックスラッシュとパイプをエスケープする", () => {
  const entry = collected("scrape", "tokyo-bunkyo", "1", "大原");
  const report = buildTruncationReport([{ ...entry, context: { roomName: "A\\|B" } }]);
  assert.match(report ?? "", /\| A\\\\\\\|B \|/);
});

test("出力に無い部屋を打ち切りとは別の表に部屋ごとに出す", () => {
  const entry = collected("scrape", "tokyo-meguro", "1", "東山社会教育館");
  const report = buildTruncationReport([{ ...entry, missingRooms: ["音楽室", "和室"] }]);
  assert.match(report ?? "", /\| 自治体 \| 施設 \| 部屋 \|\n/);
  assert.match(report ?? "", /\| tokyo-meguro \| 東山社会教育館 \| 音楽室 \|/);
  assert.match(report ?? "", /\| tokyo-meguro \| 東山社会教育館 \| 和室 \|/);
});

test("打ち切りが無く出力に無い部屋だけでもレポートを返す", () => {
  const entry = collected("scrape", "tokyo-meguro", "1", "東山社会教育館");
  const report = buildTruncationReport([{ ...entry, truncations: [], missingRooms: ["音楽室"] }]);
  assert.match(report ?? "", /\| tokyo-meguro \| 東山社会教育館 \| 音楽室 \|/);
  assert.doesNotMatch(report ?? "", /\| 位置 \|/);
});

test("施設マスタに無い施設キーを別の表に出す", () => {
  const entry = collected("scrape", "tokyo-kita", "1", "施設マスタとの照合");
  const report = buildTruncationReport([
    { ...entry, truncations: [], unmatchedKeys: ["会館A-新しい部屋"] },
  ]);
  assert.match(report ?? "", /\| 自治体 \| 施設キー \|\n/);
  assert.match(report ?? "", /\| tokyo-kita \| 会館A-新しい部屋 \|/);
  assert.doesNotMatch(report ?? "", /\| 位置 \|/);
});
