import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import type { Page } from "@playwright/test";

import { classifyFailure } from "./classifyFailure.ts";
import type { FailedStep, FailureClassification, FailureRecord } from "./failureTypes.ts";
import { runAttempt } from "./runAttempt.ts";

export interface CaptureFailureInput {
  municipality: string;
  facility: string;
  /** 文字列の `roomName` と `dateRangeStart` はファイル名の slug 生成に使われる */
  context: Record<string, unknown>;
  failedStep: FailedStep;
  error: unknown;
  sourceRef: string;
  validationErrors?: string[];
  page?: Page;
  baseDir?: string;
  contentTimeoutMs?: number;
  env?: NodeJS.ProcessEnv;
  now?: () => Date;
}

function slugify(value: string): string {
  return value.replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "");
}

// 江東区は同じ施設を期間ごとのテストに分ける。施設と部屋だけでは、別の期間の記録を上書きしたり消したりする
export function recordKey(facility: string, context: Record<string, unknown>): string[] {
  const text = (name: string) => (typeof context[name] === "string" ? context[name] : "");
  return [facility, text("roomName"), text("dateRangeStart")];
}

// Linux のファイル名の上限は 255 バイト（文字数ではない）。拡張子の分の余裕を残す
const MAX_SLUG_BYTES = 200;

export function recordHash(facility: string, context: Record<string, unknown>): string {
  const key = JSON.stringify(recordKey(facility, context));
  return createHash("sha256").update(key).digest("hex").slice(0, 16);
}

export function recordSlug(facility: string, context: Record<string, unknown>): string {
  const slug = recordKey(facility, context).map(slugify).filter(Boolean).join("-") || "failure";
  const bytes = Buffer.from(slug);
  if (bytes.length <= MAX_SLUG_BYTES) return slug;
  const suffix = `-${recordHash(facility, context)}`;
  // stream: true は、途中で切れた末尾の文字を U+FFFD にせず捨てる
  const head = new TextDecoder().decode(bytes.subarray(0, MAX_SLUG_BYTES - suffix.length), {
    stream: true,
  });
  return `${head}${suffix}`;
}

function safeErrorMessage(error: unknown): string {
  try {
    return error instanceof Error ? error.message : String(error);
  } catch {
    return "<unstringifiable error>";
  }
}

// page.content() には timeout の指定が無く、接続待ちのページでは OS が接続を諦めるまで返らない
async function contentWithin(page: Page, ms: number): Promise<string> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`page.content() exceeded ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([page.content(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function captureFailure(input: CaptureFailureInput): Promise<FailureRecord> {
  const validationErrors = input.validationErrors ?? [];
  let classification: FailureClassification;
  try {
    classification = classifyFailure(input.failedStep, input.error, validationErrors);
  } catch {
    classification = "unknown";
  }
  const baseDir = input.baseDir ?? "test-results";
  const slug = recordSlug(input.facility, input.context);
  const dir = path.join(baseDir, input.municipality, "_failures");

  let domSnapshotPath: string | null = null;
  let screenshotPath: string | null = null;
  const page = input.page;

  // 元のスクレイパー失敗をマスクしないよう、ここから先の IO 例外はすべて握りつぶす
  try {
    await fs.mkdir(dir, { recursive: true });
    if (page) {
      try {
        const html = await contentWithin(page, input.contentTimeoutMs ?? 5_000);
        const p = path.join(dir, `${slug}.html`);
        await fs.writeFile(p, html);
        domSnapshotPath = p;
      } catch {
        domSnapshotPath = null;
      }
      try {
        const p = path.join(dir, `${slug}.png`);
        await page.screenshot({ path: p, fullPage: true });
        screenshotPath = p;
      } catch {
        screenshotPath = null;
      }
    }
  } catch {
    // スナップショットなしで続行する
  }

  const error = input.error;
  const now = input.now ?? (() => new Date());
  const record: FailureRecord = {
    municipality: input.municipality,
    facility: input.facility,
    context: input.context,
    failedStep: input.failedStep,
    classification,
    errorMessage: safeErrorMessage(error),
    errorStack: error instanceof Error ? (error.stack ?? null) : null,
    validationErrors,
    domSnapshotPath,
    screenshotPath,
    sourceRef: input.sourceRef,
    ...runAttempt(input.env),
    capturedAt: now().toISOString(),
  };

  try {
    await fs.writeFile(path.join(dir, `${slug}.json`), JSON.stringify(record, null, 2));
  } catch {
    // テストは別途 red になるので検知は失われない
  }
  return record;
}

export async function clearFailure(input: {
  municipality: string;
  facility: string;
  context: Record<string, unknown>;
  baseDir?: string;
}): Promise<void> {
  const baseDir = input.baseDir ?? "test-results";
  const slug = recordSlug(input.facility, input.context);
  const dir = path.join(baseDir, input.municipality, "_failures");
  try {
    await Promise.all(
      ["json", "html", "png"].map((ext) => fs.rm(path.join(dir, `${slug}.${ext}`), { force: true }))
    );
  } catch {
    // 成功パスから呼ばれるので、削除失敗で合格テストを落とさない
  }
}
