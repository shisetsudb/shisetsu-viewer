-- 練習に貸さない本番専用のホールも予約を取るために institutions に入るので、練習会場の検索から外す列を持つ
ALTER TABLE institutions ADD COLUMN is_available_practice TEXT NOT NULL
  DEFAULT 'AVAILABILITY_DIVISION_UNKNOWN' CHECK (
    is_available_practice IN (
      'AVAILABILITY_DIVISION_INVALID', 'AVAILABILITY_DIVISION_AVAILABLE',
      'AVAILABILITY_DIVISION_UNAVAILABLE', 'AVAILABILITY_DIVISION_UNKNOWN'
    )
  );

-- 予約・料金・建物は institutions のものを使い、ここには本番会場としての属性だけを持つ
CREATE TABLE halls (
  institution_id TEXT PRIMARY KEY REFERENCES institutions (id),
  seats INTEGER NOT NULL CHECK (seats > 0),
  stage_width REAL,
  stage_depth REAL,
  is_equipped_acoustic_shell TEXT NOT NULL DEFAULT 'EQUIPMENT_DIVISION_UNKNOWN' CHECK (
    is_equipped_acoustic_shell IN (
      'EQUIPMENT_DIVISION_INVALID', 'EQUIPMENT_DIVISION_EQUIPPED',
      'EQUIPMENT_DIVISION_UNEQUIPPED', 'EQUIPMENT_DIVISION_UNKNOWN'
    )
  ),
  piano TEXT NOT NULL DEFAULT '',
  dressing_rooms INTEGER,
  is_equipped_loading_dock TEXT NOT NULL DEFAULT 'EQUIPMENT_DIVISION_UNKNOWN' CHECK (
    is_equipped_loading_dock IN (
      'EQUIPMENT_DIVISION_INVALID', 'EQUIPMENT_DIVISION_EQUIPPED',
      'EQUIPMENT_DIVISION_UNEQUIPPED', 'EQUIPMENT_DIVISION_UNKNOWN'
    )
  ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) WITHOUT ROWID;
