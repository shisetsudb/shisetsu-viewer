import type { TruncationRecord } from "./truncationRecord.ts";

export interface ShardRef {
  readonly municipality: string;
  readonly shardIndex: string;
  readonly shardTotal: string;
}

export type ScrapePhase = "scrape" | "retry" | "retry2";

export interface CollectedTruncation extends ShardRef {
  readonly phase: ScrapePhase;
  readonly record: TruncationRecord;
}

const ARTIFACT_RE = /^truncations-(scrape|retry2?)-(.+)-(\d+)-(\d+)$/;

export function parseArtifactName(name: string): (ShardRef & { phase: ScrapePhase }) | null {
  const m = ARTIFACT_RE.exec(name);
  if (!m) return null;
  return {
    phase: m[1] as ScrapePhase,
    municipality: m[2] ?? "",
    shardIndex: m[3] ?? "",
    shardTotal: m[4] ?? "",
  };
}

const sameShard = (a: ShardRef, b: ShardRef): boolean =>
  a.municipality === b.municipality &&
  a.shardIndex === b.shardIndex &&
  a.shardTotal === b.shardTotal;

const MAX_ROWS = 200;

const esc = (v: string): string => v.replace(/[\\|]/g, "\\$&").replace(/\s+/g, " ").trim();

function truncationSection(records: readonly TruncationRecord[]): string[] {
  const rows = records
    .flatMap((record) => {
      const room = typeof record.context["roomName"] === "string" ? record.context["roomName"] : "";
      return record.truncations.map((t) => ({ record, room, t }));
    })
    .sort(
      (a, b) =>
        a.record.municipality.localeCompare(b.record.municipality) ||
        a.t.label.localeCompare(b.t.label)
    );
  if (rows.length === 0) return [];

  const lines = [
    "ページ送りを途中で打ち切った（段階 extract / goNext）か、ページの一部を飛ばした（段階 skip）施設です。テストは成功扱いで、取れた部分だけが保存されています。",
    "",
    "サイトの公開期間の終わりで止まっているだけなら、その scraper の `goNext` / `extractPage` が throw せず `false` / `null` を返すように直してください。",
    "",
    "| 自治体 | 施設 | 部屋 | 位置 | 段階 | エラー |",
    "|---|---|---|---|---|---|",
    ...rows.slice(0, MAX_ROWS).map(({ record, room, t }) => {
      const position = `${t.page} / ${record.maxPages ?? "?"}`;
      const message = esc(t.message.split("\n")[0] ?? "").slice(0, 120);
      return `| ${esc(record.municipality)} | ${esc(t.label)} | ${esc(room)} | ${position} | ${t.phase} | ${message} |`;
    }),
  ];
  if (rows.length > MAX_ROWS) lines.push("", `_他 ${rows.length - MAX_ROWS} 件は省略_`);
  return lines;
}

function missingRoomSection(records: readonly TruncationRecord[]): string[] {
  const rows = records
    .flatMap((record) => record.missingRooms.map((room) => ({ record, room })))
    .sort(
      (a, b) =>
        a.record.municipality.localeCompare(b.record.municipality) ||
        a.record.facility.localeCompare(b.record.facility)
    );
  if (rows.length === 0) return [];

  const lines = [
    "targets に書いた部屋が出力にありません。テストは成功扱いで、ほかの部屋だけが保存されています。部屋名が変わっていないか、サイトから消えていないかを確かめてください。",
    "",
    "| 自治体 | 施設 | 部屋 |",
    "|---|---|---|",
    ...rows
      .slice(0, MAX_ROWS)
      .map(
        ({ record, room }) =>
          `| ${esc(record.municipality)} | ${esc(record.facility)} | ${esc(room)} |`
      ),
  ];
  if (rows.length > MAX_ROWS) lines.push("", `_他 ${rows.length - MAX_ROWS} 件は省略_`);
  return lines;
}

function unmatchedKeySection(records: readonly TruncationRecord[]): string[] {
  const rows = records
    .flatMap((record) => record.unmatchedKeys.map((key) => ({ record, key })))
    .sort(
      (a, b) =>
        a.record.municipality.localeCompare(b.record.municipality) || a.key.localeCompare(b.key)
    );
  if (rows.length === 0) return [];

  const lines = [
    "出力の施設キーが施設マスタにも除外リストにもありません。その部屋の予約は保存されていません。音楽に使える部屋なら施設マスタ（`data/institutions`）に足すか、部屋名の変化に合わせて直してください。対象外の部屋なら除外リスト（`data/excluded-rooms/<自治体>.json`）に足してください。",
    "",
    "| 自治体 | 施設キー |",
    "|---|---|",
    ...rows
      .slice(0, MAX_ROWS)
      .map(({ record, key }) => `| ${esc(record.municipality)} | ${esc(key)} |`),
  ];
  if (rows.length > MAX_ROWS) lines.push("", `_他 ${rows.length - MAX_ROWS} 件は省略_`);
  return lines;
}

export function buildTruncationReport(
  collected: readonly CollectedTruncation[],
  retriedShards: readonly ShardRef[],
  retriedTwiceShards: readonly ShardRef[] = []
): string | null {
  // やり直したシャードは全施設を取り直しているので、前のフェーズの記録は古い
  const supersededBy: Record<ScrapePhase, readonly ShardRef[]> = {
    scrape: [...retriedShards, ...retriedTwiceShards],
    retry: retriedTwiceShards,
    retry2: [],
  };
  const records = collected
    .filter((c) => !supersededBy[c.phase].some((r) => sameShard(r, c)))
    .map((c) => c.record);
  const sections = [
    truncationSection(records),
    missingRoomSection(records),
    unmatchedKeySection(records),
  ].filter((lines) => lines.length > 0);
  if (sections.length === 0) return null;
  return sections.map((lines) => lines.join("\n")).join("\n\n");
}
