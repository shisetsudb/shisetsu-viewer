import fs from "node:fs/promises";
import path from "node:path";

import { recordSlug } from "./captureFailure.ts";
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
}

interface TruncationTarget {
  municipality: string;
  facility: string;
  context: Record<string, unknown>;
  baseDir?: string;
}

// 江東区は同じ施設を期間ごとのテストに分ける。施設と部屋だけでは、別の期間の記録を上書きする
export function truncationSlug(facility: string, context: Record<string, unknown>): string {
  const start = context["dateRangeStart"];
  const slug = recordSlug(facility, context);
  return typeof start === "string" ? `${slug}-${start}` : slug;
}

function recordPath(input: TruncationTarget): string {
  const baseDir = input.baseDir ?? "test-results";
  return path.join(
    baseDir,
    input.municipality,
    "_truncations",
    `${truncationSlug(input.facility, input.context)}.json`
  );
}

// 成功したテストから呼ぶので、IO の失敗でテストを落とさない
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
  const p = recordPath(input);
  try {
    // やり直しでは空でも書く。記録が無いと、取り直して直ったのか、取り直せずに落ちたのかを集計が区別できない
    if (isEmpty && !record.phase?.startsWith("retry")) {
      await fs.rm(p, { force: true });
      return;
    }
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, JSON.stringify(record, null, 2));
  } catch {}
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
      if (Array.isArray(record.truncations)) records.push(record);
    } catch {}
  }
  return records;
}
