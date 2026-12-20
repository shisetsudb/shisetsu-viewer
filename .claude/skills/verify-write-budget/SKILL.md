---
name: verify-write-budget
description: api の D1 日次書き込み予算（DAILY_WRITE_BUDGET）が無料枠 10 万行／日を守れるかを TLA+ で網羅検査する。予約の admin 書き込み経路、scrape_runs、scraper のチャンク送信や並列度、scraper ワークフローの matrix を変えたときに使う。
---

# D1 日次書き込み予算の形式検証

## 何を守っているか

- **性質**: scraper の全シャードが並列に `PUT /v1/admin/reservations` を送っても、D1 にある UTC 1 日分の書き込み行数は無料枠（10 万行）を超えない。
- **害**: 超えると、その UTC 日の残りは D1 への書き込みがすべて失敗し、予約データが翌 00:00 UTC まで更新されない。

予算チェックは「読んでから書く」構造で、判定・書き込み・記録の 3 つは別々の D1 呼び出しになっている。テストは逐次の 1 リクエストしか通さないので、並列のシャードが判定を同時に通るケースと、UTC の日付をまたぐケースを TLC に全通り調べさせる。

## いつ使うか

次のどれかに触れる変更のあとで回す。

| モデルの要素 | コード |
| --- | --- |
| `CheckBudget` | `packages/api/src/worker.ts` の `handleAdminReservations` 内の `todayRowsWritten(env.DB) > DAILY_WRITE_BUDGET` |
| `UpsertReservations` | `packages/api/src/db/upsert.ts` の `upsertReservations`（D1 はこの文の書き込み行数を実行した UTC 日に計上する） |
| `RecordScrapeRun` | `upsert.ts` の `recordScrapeRun`（キーは `(reservation_system, run_id)`、競合時は `rows_written` を加算し `run_date` は据え置き） |
| `TodayRowsWritten` / `SumRows` | `upsert.ts` の `todayRowsWritten`（`run_date = date('now')` の合計） |
| `Shards`、各シャードの逐次チャンク、`"deferred"` で止まる | `packages/scraper/tools/backend/api.ts` の `upsertReservations`（`CHUNK = 500`、`res.deferred` で `break`） |
| `RunOf`（同じ自治体のシャードは同じ行を共有） | `packages/scraper/tools/updateReservations.ts` の `runId = GITHUB_RUN_ID`（全シャード・再実行で共通） |
| `UtcMidnight` | D1 無料枠が 00:00 UTC にリセットされること。SQLite の `date('now')` も UTC |
| 並列度 | `.github/workflows/scraper.yml` の `scrape` / `retry_scrape` / `second_retry_scrape` matrix（前の段階がすべて終わってから次が始まるので、段階どうしは並ばない。`max-parallel` 無し。GitHub Free の同時実行上限は 20 ジョブ） |

`packages/api/migrations/` で `scrape_runs` の主キーや列を変えたときも対象。

## 回し方

```sh
npm run test:formal -w @shisetsu-viewer/api
```

Java が要る（`brew install openjdk`）。TLC 1.7.4 の jar は初回に `~/.cache/shisetsu-viewer/` へ取得し、sha256 を照合する。所要時間は数秒。

出力は設定ごとに `ok` か `FAIL` を出す。期待値は `packages/api/formal/check.sh` の `for entry in ...` にある。

- `SameDay: pass` は、日付をまたがない限り無料枠を守れることを示す。
- `AcrossMidnight: violates:WithinFreeTier` は、下の既知の不具合が直っていないという期待どおりの結果。

## 既知の不具合（AcrossMidnight）

`scrape_runs` の `run_date` は、その run の最初のチャンクを記録した UTC 日に固定され、あとのチャンクは同じ行に加算される。そのため 00:00 UTC をまたいだ run は、日付が変わってからの書き込みを前日分として記録する。当日の `todayRowsWritten` はその書き込みを数えないので、予算チェックが効かなくなる。反例の流れは次のとおり。

1. シャード a1 が 23:59 に最初のチャンクを書き、`scrape_runs` の行が前日付で作られる。
2. 00:00 UTC を過ぎる。
3. a1 と a2（同じ自治体・同じ `GITHUB_RUN_ID`）は書き続ける。記録は前日の行に加算され、当日の合計は 0 のまま予算チェックを通り続け、当日の D1 書き込みが無料枠を超える。

実際に起きている。定時実行は cron の遅延で 23:58 UTC に始まり 01:52 UTC まで書いた回があり、手動実行も 0 時をまたぐ。失敗したジョブを翌日に「Re-run failed jobs」した場合も、`GITHUB_RUN_ID` が同じなので全量が元の日付に記録される。

直したら `AcrossMidnight` の期待値を `pass` に戻す。モデル側の対応する直し方の例は、`RecordScrapeRun` の記録先を `(RunOf[s], day)` ごとの行にすること。

## 結果の読み方

TLC の反例は、pstack の `/statechart` スキルで読む。不変条件の違反は最短経路として平易な手順になり、検査が通ったときは状態遷移の図が描ける。

`FAIL` が出たら、本物の不具合かモデルの誤りかを次の順で切り分ける。

1. 反例の各ステップを、上の表のコードに 1 つずつ当てる。コードでは起こりえないステップ（たとえば、コードでは 1 回の D1 呼び出しで済む処理をモデルが 2 ステップに分けている）があれば、モデルの誤り。
2. どのステップもコードで起こりうるなら、本物の不具合。性質やモデルを弱めて通さない。反例をコードの言葉で報告する。
3. 意図した仕様変更（予算値、並列度、記録の形）なら、モデルと `check.sh` の期待値を一緒に更新し、更新後も性質が失敗しうることを確かめる（下記）。

## 範囲と前提

- `SameDay.cfg` は縮尺モデルで、3 シャード（2 シャードが同じ run の行を共有）、各 3 チャンク、`W = 1`、`Budget = 3`、`Limit = 6` で全状態を探索する。`Limit - Budget >= シャード数 × W` のときに限り成り立つ（`Limit = 5` で破れることを確認済み）。
- 本番の値に当てはめると、余裕幅は 100,000 − 80,000 = 20,000 行。1 リクエストは最大 500 行で、INSERT は表と `idx_reservations_date`、空いた時刻が変わる UPDATE は表と `idx_reservations_last_vacated` の 2 行を書くので最大 1,000 行。並列 20 ジョブなら 20 × 1,000 = 20,000 行となり、余裕はちょうど 0。
- モデルに入っていないもの:
  - 予算に数えない書き込み（`recordScrapeRun` 自身、施設・建物・祝日の upsert）。いずれも上の余裕幅を削る。
  - `upsertReservations` と `recordScrapeRun` のあいだで Worker が落ちる場合。
  - 35 日より古い `scrape_runs` の剪定。
  - 1 チャンクの書き込み行数の実測分布。
- `AcrossMidnight.cfg` は `MaxDay = 1`（日付の境界 1 回）。

## 検証の更新

モデルを変えたら、各不変条件が壊れた変更を捕まえることを確かめる。手順は、実コードに一時的に壊れた変更を入れ、同じ変更をモデルに写して `npm run test:formal` が `FAIL` を出すのを見てから、両方を戻すこと。これまでに捕まえた例は次のとおり。

- `handleAdminReservations` から予算チェックを外す → `SameDay` が `WithinFreeTier` 違反。
- `recordScrapeRun` の `rows_written = scrape_runs.rows_written + excluded.rows_written` を `excluded.rows_written` にする → `SameDay` が `CountedOnTheDayBilled` 違反。

## 同期の記録

- 最後にモデルとコードの一致を確かめたコミット: `6f6fdaa`
- 対象ファイル: 上の表のファイルと `packages/api/migrations/`（`scrape_runs`）

`git diff 6f6fdaa -- packages/api/src/worker.ts packages/api/src/db/upsert.ts packages/scraper/tools/backend/api.ts packages/scraper/tools/updateReservations.ts packages/api/migrations .github/workflows/scraper.yml` に変更があれば、モデルが今のコードを表しているかを見直す。見直してモデルがコードを表していると確かめた後でだけ、上のコミットを進める。
