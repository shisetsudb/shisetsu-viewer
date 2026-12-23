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
import { clearTruncationRecord, writeTruncationRecord } from "./truncationRecord.ts";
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
      const [start, end, weekday] = opts.maintenanceWindowJst;
      const day = weekday === undefined ? "" : `${weekday} `;
      throw new MaintenanceWindowError(
        `${label}: within site maintenance window (${day}${start}:00-${end}:00 JST)`
      );
    }
    searchPage = await opts.prepare();
    step = "extract";
    const extractOutput = await opts.extract(searchPage);
    truncations = drainPaginationEvents();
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
    const target = { municipality, facility, context, ...(baseDir !== undefined && { baseDir }) };
    if (truncations.length > 0 || missingRooms.length > 0) {
      await writeTruncationRecord({
        ...target,
        truncations,
        missingRooms,
        ...(opts.maxPages !== undefined && { maxPages: opts.maxPages }),
      });
    } else {
      await clearTruncationRecord(target);
    }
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
