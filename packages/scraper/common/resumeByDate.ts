import { addDays, format, parseISO } from "date-fns";

import type { PaginateOptions } from "./paginate.ts";

const DEFAULT_MAX_RECOVERIES = 3;

export interface ResumeByDateOptions<Days, Item> {
  readDays: () => Promise<Days>;
  /** 表示中の期間の日付（yyyy-MM-dd、昇順） */
  datesOf: (days: Days) => readonly string[];
  toItems: (days: Days) => Promise<Item[]>;
  goNext: () => Promise<boolean>;
  /** 検索からやり直し、date から始まる期間を表示する */
  reopen: (date: Date) => Promise<void>;
  /** 検索し直す回数の合計の上限。検索し直し自体の失敗も数える */
  maxRecoveries?: number;
}

/** 途中で失敗したら、検索し直して失敗した期間の初日から続ける collectPaginated 用のページ送り */
export function resumeByDate<Days, Item>(
  opts: ResumeByDateOptions<Days, Item>
): Pick<PaginateOptions<Item>, "extractPage" | "goNext"> {
  const maxRecoveries = opts.maxRecoveries ?? DEFAULT_MAX_RECOVERIES;
  let recoveries = 0;
  // 未読の期間の初日。読む前に失敗したとき、前の期間の日付で開き直すと重複する。
  let start: string | undefined;
  let next: string | undefined;

  async function recover(expected: string | undefined, cause: unknown): Promise<void> {
    if (expected === undefined || recoveries >= maxRecoveries) throw cause;
    let actual: string | undefined;
    let reason = cause;
    for (;;) {
      recoveries++;
      console.warn(`ページ送りに失敗。検索し直して ${expected} から表示する: ${String(reason)}`);
      try {
        await opts.reopen(parseISO(expected));
        actual = opts.datesOf(await opts.readDays())[0];
        break;
      } catch (retryError) {
        if (recoveries >= maxRecoveries) {
          throw new Error(`検索し直しても失敗: ${String(retryError)}\n${String(cause)}`, {
            cause: retryError,
          });
        }
        reason = retryError;
      }
    }
    if (actual !== expected) {
      throw new Error(`${expected} から表示するはずが ${actual} から表示された\n${String(cause)}`, {
        cause,
      });
    }
  }

  return {
    async extractPage() {
      start = next;
      for (;;) {
        try {
          const days = await opts.readDays();
          const dates = opts.datesOf(days);
          const last = dates.at(-1);
          start = dates[0];
          next = last && format(addDays(parseISO(last), 1), "yyyy-MM-dd");
          return await opts.toItems(days);
        } catch (e) {
          await recover(start, e);
        }
      }
    },

    async goNext() {
      try {
        return await opts.goNext();
      } catch (e) {
        await recover(next, e);
        return true;
      }
    },
  };
}
