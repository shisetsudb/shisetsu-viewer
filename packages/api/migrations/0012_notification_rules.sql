-- 利用者 1 人 1 行。条件ごとに行を分けないのは、保存 1 回の書き込みを 1 行に抑えて D1 の日次書き込み枠を守るため。
-- sub は Auth0 の不透明な ID。メールアドレスや氏名は D1 に置かない。
CREATE TABLE notification_rules (
  sub TEXT PRIMARY KEY,
  rules TEXT NOT NULL CHECK (json_valid(rules)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) WITHOUT ROWID;
