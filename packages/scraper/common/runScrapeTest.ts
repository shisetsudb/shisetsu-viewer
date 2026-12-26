import type { Page } from "@playwright/test";
import type { MaintenanceWindowJst } from "@shisetsu-viewer/shared";

import { captureFailure, clearFailure } from "./captureFailure.ts";
import { MaintenanceWindowError } from "./errors.ts";
import type { FailedStep } from "./failureTypes.ts";
import { isWithinMaintenanceWindow } from "./maintenanceWindow.ts";
import {
  drainPaginationEvents,
  resetPaginationEvents,
  type PaginationTruncation,
} from "./paginate.ts";
import { writeSkipRecord } from "./skipRecord.ts";
import { writeTruncationRecord } from "./truncationRecord.ts";
import type { TransformOutput } from "./types.ts";
import { findMissingRooms, validateTransformOutput } from "./validation.ts";

export interface RunScrapeTestOptions<E extends { length: number }> {
  municipality: string;
  facility: string;
  /** roomName キーは失敗レコードの slug 生成に使われる */
  context: Record<string, unknown>;
  sourceRef: string;
  page: Page;
  label?: string;
  prepare: () => Promise<Page>;
  extract: (searchPage: Page) => Promise<E>;
  transform: (extractOutput: E) => Promise<TransformOutput>;
  persist: (transformOutput: TransformOutput) => Promise<void>;
  baseDir?: string;
  expectedRooms?: readonly string[];
  maxPages?: number;
  maintenanceWindowJst?: MaintenanceWindowJst;
  now?: Date;
}

function describeWindow([start, end, weekday]: MaintenanceWindowJst): string {
  const day = weekday === undefined ? "" : `${weekday} `;
  return `${day}${start}:00-${end}:00 JST`;
}

export async function runScrapeTest<E extends { length: number }>(
  opts: RunScrapeTestOptions<E>
): Promise<void> {
  const { municipality, facility, context, sourceRef, page, baseDir } = opts;
  const label = opts.label ?? facility;
  console.time(label);

  let searchPage: Page | undefined;
  let step: FailedStep = "prepare";
  let validationErrors: string[] = [];
  let truncations: PaginationTruncation[] = [];
  let missingRooms: string[] = [];
  resetPaginationEvents();
  try {
    if (
      opts.maintenanceWindowJst &&
      isWithinMaintenanceWindow(opts.maintenanceWindowJst, opts.now ?? new Date())
    ) {
      throw new MaintenanceWindowError(
        `${label}: within site maintenance window (${describeWindow(opts.maintenanceWindowJst)})`
      );
    }
    searchPage = await opts.prepare();
    step = "extract";
    const extractOutput = await opts.extract(searchPage);
    truncations = drainPaginationEvents();
    const closedDuringExtract =
      truncations.length > 0 &&
      opts.maintenanceWindowJst !== undefined &&
      isWithinMaintenanceWindow(opts.maintenanceWindowJst, opts.now ?? new Date())
        ? opts.maintenanceWindowJst
        : undefined;
    if (extractOutput.length === 0) {
      throw new Error(`extract returned no rows for ${label}`);
    }
    step = "transform";
    const transformOutput = await opts.transform(extractOutput);
    if (transformOutput.length === 0) {
      throw new Error(`transform produced no records for ${label}`);
    }
    step = "validate";
    validationErrors = validateTransformOutput(transformOutput);
    if (validationErrors.length > 0) {
      throw new Error(`validation failed for ${label}: ${validationErrors.join("; ")}`);
    }
    // 部屋が無いのは閉室や一時的な非表示でも起きうるので、失敗にせず記録に残す
    missingRooms = findMissingRooms(transformOutput, opts.expectedRooms ?? []);
    if (missingRooms.length > 0) {
      console.warn(`[${label}] Rooms missing from output: ${missingRooms.join(", ")}`);
    }
    console.timeEnd(label);

    step = "persist";
    await opts.persist(transformOutput);
    await clearFailure({
      municipality,
      facility,
      context,
      ...(baseDir !== undefined && { baseDir }),
    });
    if (closedDuringExtract) {
      // 空の打ち切り記録も書かない。やり直しの回で書くと、前の回の打ち切りが直ったことになる
      const stops = truncations.map(
        (t) =>
          `${t.label} ${t.page} / ${opts.maxPages ?? "?"} ${t.phase}: ${t.message.split("\n")[0]}`
      );
      const reason = `${label}: entered site maintenance window (${describeWindow(closedDuringExtract)}) while paginating, saved partial output (${stops.join("; ")})`;
      console.warn(`[${label}] メンテ窓に入ったため途中まで保存: ${reason}`);
      await writeSkipRecord({
        municipality,
        facility,
        context,
        reason,
        ...(baseDir !== undefined && { baseDir }),
      });
      return;
    }
    await writeTruncationRecord({
      municipality,
      facility,
      context,
      truncations,
      missingRooms,
      ...(baseDir !== undefined && { baseDir }),
      ...(opts.maxPages !== undefined && { maxPages: opts.maxPages }),
    });
  } catch (e) {
    if (e instanceof MaintenanceWindowError) {
      console.warn(`[${label}] メンテ窓のためスキップ: ${e.message}`);
      await writeSkipRecord({
        municipality,
        facility,
        context,
        reason: e.message,
        ...(baseDir !== undefined && { baseDir }),
      });
      throw e;
    }
    // extract で throw した場合はまだ drain していない
    if (truncations.length === 0) truncations = drainPaginationEvents();
    const failureContext =
      truncations.length > 0 ? { ...context, paginationTruncations: truncations } : context;
    await captureFailure({
      municipality,
      facility,
      context: failureContext,
      failedStep: step,
      error: e,
      validationErrors,
      sourceRef,
      page: searchPage ?? page,
      ...(baseDir !== undefined && { baseDir }),
    });
    throw e;
  } finally {
    if (searchPage) await searchPage.close().catch(() => {});
    if (searchPage !== page) await page.close().catch(() => {});
  }
}
