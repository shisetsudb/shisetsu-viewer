import { env } from "cloudflare:test";
import { expect, it } from "vitest";

import { listScrapeRuns } from "../src/db/queries.ts";
import { todayRowsWritten } from "../src/db/upsert.ts";

it("0016 は scrape_runs を日 × 予約システムの合計と最終取得時刻で写し、元の表を変えない", async () => {
  const migration = env.TEST_MIGRATIONS.find(({ name }) => name.startsWith("0016_"));
  if (!migration) throw new Error("0016 が無い");
  await env.DB.exec("DROP TABLE daily_writes");
  await env.DB.prepare(
    `INSERT INTO scrape_runs (reservation_system, run_id, run_date, fetched_at, rows_written) VALUES
       ('tokyo-koutou', 'run-1', date('now', '-1 day'), '2026-12-19T09:00:00.000Z', 100),
       ('tokyo-koutou', 'run-2', date('now', '-1 day'), '2026-12-20T01:52:00.000Z', 20),
       ('tokyo-koutou', 'run-3', date('now'), '2026-12-20T09:00:00.000Z', 7),
       ('tokyo-kita', 'run-1', date('now', '-1 day'), '2026-12-19T09:10:00.000Z', 50),
       ('tokyo-kita', 'run-3', date('now'), '2026-12-20T09:10:00.000Z', 3),
       ('tokyo-kita', 'run-4', date('now'), '2026-12-20T21:10:00.000Z', 0)`
  ).run();
  const scrapeRuns = () => env.DB.prepare("SELECT * FROM scrape_runs").all();
  const before = (await scrapeRuns()).results;

  await env.DB.batch(migration.queries.map((query) => env.DB.prepare(query)));

  const { results } = await env.DB.prepare(
    `SELECT run_date = date('now') AS is_today, reservation_system, fetched_at, rows_written
     FROM daily_writes ORDER BY run_date, reservation_system`
  ).all();
  expect(results.map((row) => Object.values(row))).toEqual([
    [0, "tokyo-kita", "2026-12-19T09:10:00.000Z", 50],
    [0, "tokyo-koutou", "2026-12-20T01:52:00.000Z", 120],
    [1, "tokyo-kita", "2026-12-20T21:10:00.000Z", 3],
    [1, "tokyo-koutou", "2026-12-20T09:00:00.000Z", 7],
  ]);
  expect(await todayRowsWritten(env.DB)).toBe(10);
  expect(await listScrapeRuns(env.DB)).toEqual([
    {
      reservation_system: "tokyo-kita",
      municipality: "MUNICIPALITY_KITA",
      fetched_at: "2026-12-20T21:10:00.000Z",
    },
    {
      reservation_system: "tokyo-koutou",
      municipality: "MUNICIPALITY_KOUTOU",
      fetched_at: "2026-12-20T09:00:00.000Z",
    },
  ]);
  expect((await scrapeRuns()).results).toEqual(before);
});
