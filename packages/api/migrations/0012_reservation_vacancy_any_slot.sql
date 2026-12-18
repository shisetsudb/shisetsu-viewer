-- 2 コマに分かれた時間帯は、どちらかが空いていれば空きとする。
-- STORED の is_*_vacant を作り直さないのは、全行の書き換えで D1 の日次書き込み枠を超えるため（VIRTUAL の ADD COLUMN は行を書かない）。
ALTER TABLE reservations ADD COLUMN has_morning_vacancy INTEGER GENERATED ALWAYS AS (
  COALESCE('RESERVATION_STATUS_VACANT' IN (
    json_extract(reservation, '$.RESERVATION_DIVISION_MORNING'),
    json_extract(reservation, '$.RESERVATION_DIVISION_MORNING_ONE'),
    json_extract(reservation, '$.RESERVATION_DIVISION_MORNING_TWO')
  ), 0)
) VIRTUAL;
ALTER TABLE reservations ADD COLUMN has_afternoon_vacancy INTEGER GENERATED ALWAYS AS (
  COALESCE('RESERVATION_STATUS_VACANT' IN (
    json_extract(reservation, '$.RESERVATION_DIVISION_AFTERNOON'),
    json_extract(reservation, '$.RESERVATION_DIVISION_AFTERNOON_ONE'),
    json_extract(reservation, '$.RESERVATION_DIVISION_AFTERNOON_TWO')
  ), 0)
) VIRTUAL;
ALTER TABLE reservations ADD COLUMN has_evening_vacancy INTEGER GENERATED ALWAYS AS (
  COALESCE('RESERVATION_STATUS_VACANT' IN (
    json_extract(reservation, '$.RESERVATION_DIVISION_EVENING'),
    json_extract(reservation, '$.RESERVATION_DIVISION_EVENING_ONE'),
    json_extract(reservation, '$.RESERVATION_DIVISION_EVENING_TWO')
  ), 0)
) VIRTUAL;
