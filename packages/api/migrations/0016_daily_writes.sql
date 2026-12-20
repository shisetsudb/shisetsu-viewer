-- 主キーを run_date から始める。当日の合計と剪定が、台帳の全行を読まずに済む。
CREATE TABLE daily_writes (
  run_date TEXT NOT NULL,   -- UTC 日付（D1 の枠は 00:00 UTC リセット）
  reservation_system TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  rows_written INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (run_date, reservation_system)
) WITHOUT ROWID;

-- 写さないと、当日の書き込み予算（todayRowsWritten）が 0 に戻り、最終取得時刻も消える。
-- scrape_runs をここで消さない。Worker が切り替わるまで、旧 Worker が読み書きする。
INSERT INTO daily_writes (run_date, reservation_system, fetched_at, rows_written)
SELECT run_date, reservation_system, MAX(fetched_at), SUM(rows_written)
FROM scrape_runs
GROUP BY run_date, reservation_system;
