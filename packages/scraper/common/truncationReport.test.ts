import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildTruncationReport,
  type CollectedTruncation,
  parseArtifactName,
  type ScrapePhase,
  type ShardRef,
} from "./truncationReport.ts";

function collected(
  phase: ScrapePhase,
  municipality: string,
  shardIndex: string,
  label: string
): CollectedTruncation {
  return {
    phase,
    municipality,
    shardIndex,
    shardTotal: "3",
    record: {
      municipality,
      facility: label,
      context: {},
      maxPages: 31,
      truncations: [
        { label, page: 12, phase: "goNext", message: "Timeout 15000ms exceeded.\nCall log:" },
      ],
      missingRooms: [],
      unmatchedKeys: [],
      capturedAt: "2026-10-23T00:00:00.000Z",
    },
  };
}

const koutouShard = (shardIndex: string): ShardRef => ({
  municipality: "tokyo-koutou",
  shardIndex,
  shardTotal: "3",
});

test("artifact 名からフェーズとシャードを読む", () => {
  assert.deepEqual(parseArtifactName("truncations-retry-tokyo-kita-genkiplaza-2-5"), {
    phase: "retry",
    municipality: "tokyo-kita-genkiplaza",
    shardIndex: "2",
    shardTotal: "5",
  });
  assert.deepEqual(parseArtifactName("truncations-retry2-tokyo-koutou-5-11"), {
    phase: "retry2",
    municipality: "tokyo-koutou",
    shardIndex: "5",
    shardTotal: "11",
  });
  assert.equal(parseArtifactName("failures-retry-tokyo-kita-2-5"), null);
});

test("打ち切りが無ければ null を返す", () => {
  assert.equal(buildTruncationReport([], []), null);
});

test("位置を maxPages 付きで、エラーを 1 行目だけ表に出す", () => {
  const report = buildTruncationReport([collected("scrape", "tokyo-bunkyo", "1", "大原")], []);
  assert.match(
    report ?? "",
    /\| tokyo-bunkyo \| 大原 \|  \| 12 \/ 31 \| goNext \| Timeout 15000ms exceeded\. \|/
  );
  assert.doesNotMatch(report ?? "", /Call log/);
});

test("retry したシャードは scrape フェーズの記録を捨てて retry の記録だけを使う", () => {
  const report = buildTruncationReport(
    [
      collected("scrape", "tokyo-bunkyo", "1", "大原"),
      collected("scrape", "tokyo-bunkyo", "2", "勤労福祉会館"),
      collected("retry", "tokyo-bunkyo", "1", "駒込"),
    ],
    [{ municipality: "tokyo-bunkyo", shardIndex: "1", shardTotal: "3" }]
  );
  assert.doesNotMatch(report ?? "", /大原/);
  assert.match(report ?? "", /勤労福祉会館/);
  assert.match(report ?? "", /駒込/);
});

test("2 回やり直したシャードは 2 回目の記録だけを使い、1 回のシャードは 1 回目の記録を使う", () => {
  const report = buildTruncationReport(
    [
      collected("scrape", "tokyo-koutou", "1", "初回A"),
      collected("retry", "tokyo-koutou", "1", "一回目A"),
      collected("retry2", "tokyo-koutou", "1", "二回目A"),
      collected("scrape", "tokyo-koutou", "2", "初回B"),
      collected("retry", "tokyo-koutou", "2", "一回目B"),
      collected("scrape", "tokyo-koutou", "3", "初回C"),
    ],
    [koutouShard("1"), koutouShard("2")],
    [koutouShard("1")]
  );
  const labels = [...(report ?? "").matchAll(/(?:初回|一回目|二回目)[ABC]/g)].map((m) => m[0]);
  assert.deepEqual(labels.sort(), ["一回目B", "二回目A", "初回C"].sort());
});

test("表のセルを壊さないようバックスラッシュとパイプをエスケープする", () => {
  const entry = collected("scrape", "tokyo-bunkyo", "1", "大原");
  const report = buildTruncationReport(
    [{ ...entry, record: { ...entry.record, context: { roomName: "A\\|B" } } }],
    []
  );
  assert.match(report ?? "", /\| A\\\\\\\|B \|/);
});

test("出力に無い部屋を打ち切りとは別の表に部屋ごとに出す", () => {
  const entry = collected("scrape", "tokyo-meguro", "1", "東山社会教育館");
  const report = buildTruncationReport(
    [{ ...entry, record: { ...entry.record, missingRooms: ["音楽室", "和室"] } }],
    []
  );
  assert.match(report ?? "", /\| 自治体 \| 施設 \| 部屋 \|\n/);
  assert.match(report ?? "", /\| tokyo-meguro \| 東山社会教育館 \| 音楽室 \|/);
  assert.match(report ?? "", /\| tokyo-meguro \| 東山社会教育館 \| 和室 \|/);
});

test("打ち切りが無く出力に無い部屋だけでもレポートを返す", () => {
  const entry = collected("scrape", "tokyo-meguro", "1", "東山社会教育館");
  const report = buildTruncationReport(
    [{ ...entry, record: { ...entry.record, truncations: [], missingRooms: ["音楽室"] } }],
    []
  );
  assert.match(report ?? "", /\| tokyo-meguro \| 東山社会教育館 \| 音楽室 \|/);
  assert.doesNotMatch(report ?? "", /\| 位置 \|/);
});

test("施設マスタに無い施設キーを別の表に出す", () => {
  const entry = collected("scrape", "tokyo-kita", "1", "施設マスタとの照合");
  const report = buildTruncationReport(
    [
      {
        ...entry,
        record: { ...entry.record, truncations: [], unmatchedKeys: ["会館A-新しい部屋"] },
      },
    ],
    []
  );
  assert.match(report ?? "", /\| 自治体 \| 施設キー \|\n/);
  assert.match(report ?? "", /\| tokyo-kita \| 会館A-新しい部屋 \|/);
  assert.doesNotMatch(report ?? "", /\| 位置 \|/);
});
