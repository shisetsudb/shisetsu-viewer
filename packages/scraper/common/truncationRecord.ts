import fs from "node:fs/promises";
import path from "node:path";

import { recordHash, recordSlug } from "./captureFailure.ts";
import type { PaginationTruncation } from "./paginate.ts";
import { runAttempt } from "./runAttempt.ts";

export interface TruncationRecord {
  readonly municipality: string;
  readonly facility: string;
  readonly context: Record<string, unknown>;
  readonly maxPages: number | null;
  readonly truncations: readonly PaginationTruncation[];
  readonly missingRooms: readonly string[];
  readonly unmatchedKeys: readonly string[];
  readonly phase: string | null;
  readonly shard: string | null;
  readonly capturedAt: string;
  /** 記録を正しく書けなかった、または読めなかった理由 */
  readonly recordError?: string;
}

interface TruncationTarget {
  municipality: string;
  facility: string;
  context: Record<string, unknown>;
  baseDir?: string;
}

const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));

// Playwright の dot reporter は改行せずに点を出す。行頭でないとワークフローコマンドとして解釈されない
function annotate(level: "warning" | "error", message: string): void {
  console.warn(`\n::${level}::${message.replace(/\s+/g, " ")}`);
}

// 成功したテストから呼ぶので、IO の失敗でテストを落とさない。
// 代わりに目印の記録を残す。何も残らないと、集計が「打ち切りなし」と区別できず Issue を閉じる
export async function writeTruncationRecord(
  input: TruncationTarget & {
    maxPages?: number;
    truncations: readonly PaginationTruncation[];
    missingRooms?: readonly string[];
    unmatchedKeys?: readonly string[];
    env?: NodeJS.ProcessEnv;
    now?: () => Date;
  }
): Promise<void> {
  const record: TruncationRecord = {
    municipality: input.municipality,
    facility: input.facility,
    context: input.context,
    maxPages: input.maxPages ?? null,
    truncations: input.truncations,
    missingRooms: input.missingRooms ?? [],
    unmatchedKeys: input.unmatchedKeys ?? [],
    ...runAttempt(input.env),
    capturedAt: (input.now ?? (() => new Date()))().toISOString(),
  };
  const isEmpty = [record.truncations, record.missingRooms, record.unmatchedKeys].every(
    (list) => list.length === 0
  );
  const dir = path.join(input.baseDir ?? "test-results", input.municipality, "_truncations");
  const p = path.join(dir, `${recordSlug(input.facility, input.context)}.json`);
  try {
    // やり直しでは空でも書く。記録が無いと、取り直して直ったのか、取り直せずに落ちたのかを集計が区別できない
    if (isEmpty && !record.phase?.startsWith("retry")) {
      await fs.rm(p, { force: true });
      return;
    }
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(p, JSON.stringify(record, null, 2));
  } catch (e) {
    const recordError = errorMessage(e);
    const target = `${input.municipality} ${input.facility}`;
    annotate("warning", `打ち切りの記録を書けませんでした: ${target}: ${recordError}`);
    try {
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(
        path.join(dir, `write-failed-${recordHash(input.facility, input.context)}.json`),
        JSON.stringify({ ...record, recordError }, null, 2)
      );
    } catch (e2) {
      annotate("error", `打ち切りの記録の目印も書けませんでした: ${target}: ${errorMessage(e2)}`);
    }
  }
}

// 書きかけで壊れた記録を読み飛ばすと、打ち切りが無かったことになる
function unreadableRecord(file: string, e: unknown): TruncationRecord {
  return {
    municipality: "不明",
    facility: file,
    context: {},
    maxPages: null,
    truncations: [],
    missingRooms: [],
    unmatchedKeys: [],
    phase: null,
    shard: null,
    capturedAt: "",
    recordError: `記録を読めません: ${errorMessage(e)}`,
  };
}

// download-artifact は artifact が 1 つだと名前のディレクトリを作らずに展開するので、階層に意味を持たせない
export async function readTruncationRecords(dir: string): Promise<TruncationRecord[]> {
  let files: string[];
  try {
    files = (await fs.readdir(dir, { recursive: true })).filter((f) => f.endsWith(".json"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
  const records: TruncationRecord[] = [];
  for (const file of files.sort()) {
    try {
      const record = JSON.parse(await fs.readFile(path.join(dir, file), "utf8"));
      if (!Array.isArray(record?.truncations)) throw new Error("truncations がありません");
      records.push(record);
    } catch (e) {
      records.push(unreadableRecord(file, e));
    }
  }
  return records;
}
