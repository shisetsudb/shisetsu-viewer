-- 部分インデックスにするのは、一度も空きに変わっていない行（大半）の書き込みを増やさないため。
ALTER TABLE reservations ADD COLUMN last_vacated_at TEXT GENERATED ALWAYS AS (
  NULLIF(MAX(COALESCE(morning_vacated_at, ''), COALESCE(afternoon_vacated_at, ''), COALESCE(evening_vacated_at, '')), '')
) VIRTUAL;
CREATE INDEX idx_reservations_last_vacated ON reservations (last_vacated_at)
  WHERE last_vacated_at IS NOT NULL;

DROP TABLE notification_rules;
