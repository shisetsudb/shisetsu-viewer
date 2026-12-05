import type { InstitutionSummary, ReservationSearchHit } from "@shisetsu-viewer/shared";
import { describe, expect, it } from "vitest";

import { createMockInstitutionSummary, createMockReservationSearchHit } from "../test/mocks/data";
import { INSTITUTION_COLUMNS, RESERVATION_SEARCH_COLUMNS } from "./columns";

const institutionParams = (row: InstitutionSummary) => ({
  id: row.id,
  value: undefined,
  row,
  columns: INSTITUTION_COLUMNS,
});

describe("INSTITUTION_COLUMNS", () => {
  it("隠しカラム(is_equipped_music_stand)のvalueGetterが正しい値を返す", () => {
    const row = createMockInstitutionSummary();
    const col = INSTITUTION_COLUMNS.find((c) => c.field === "is_equipped_music_stand");
    expect(col?.valueGetter?.(institutionParams(row))).toBeTruthy();
  });

  it("隠しカラム(is_equipped_piano)のvalueGetterが正しい値を返す", () => {
    const row = createMockInstitutionSummary();
    const col = INSTITUTION_COLUMNS.find((c) => c.field === "is_equipped_piano");
    expect(col?.valueGetter?.(institutionParams(row))).toBeTruthy();
  });

  it.each([
    ["institution_size", { institution_size: "INVALID" }],
    ["is_available_strings", { is_available_strings: "INVALID" }],
    ["is_available_woodwind", { is_available_woodwind: "INVALID" }],
    ["is_available_brass", { is_available_brass: "INVALID" }],
    ["is_available_percussion", { is_available_percussion: "INVALID" }],
    ["is_equipped_music_stand", { is_equipped_music_stand: "INVALID" }],
    ["is_equipped_piano", { is_equipped_piano: "INVALID" }],
  ] as const)("%sのvalueGetterが不明な値に対して空文字を返す", (field, overrides) => {
    const row = createMockInstitutionSummary(overrides);
    const col = INSTITUTION_COLUMNS.find((c) => c.field === field);
    expect(col?.valueGetter?.(institutionParams(row))).toBe("");
  });

  it("building_and_institutionのvalueGetterが区名を施設名の前に付ける", () => {
    const row = createMockInstitutionSummary();
    const col = INSTITUTION_COLUMNS.find((c) => c.field === "building_and_institution");
    expect(col?.valueGetter?.(institutionParams(row))).toBe(
      "江東区 テスト文化センター 音楽練習室A"
    );
  });
});

const reservationParams = (hit: ReservationSearchHit, fetchedAt?: string) => ({
  id: "row-1",
  value: undefined,
  row: { id: "row-1", fetched_at: fetchedAt, ...hit },
  columns: RESERVATION_SEARCH_COLUMNS,
});

describe("RESERVATION_SEARCH_COLUMNS", () => {
  it("building_and_institutionのvalueGetterが空値を詰める", () => {
    const hit = createMockReservationSearchHit({
      institution: {
        id: "test-id",
        building_id: "test-building-id",
        municipality: "MUNICIPALITY_KOUTOU",
        building: "",
        institution: "",
        institution_size: "INSTITUTION_SIZE_MEDIUM",
        reservation_system: "tokyo-koutou",
      },
    });
    const col = RESERVATION_SEARCH_COLUMNS.find((c) => c.field === "building_and_institution");
    expect(col?.valueGetter?.(reservationParams(hit))).toBe("江東区");
  });

  it("institution_sizeのvalueGetterが不明な値に対して空文字を返す", () => {
    const hit = createMockReservationSearchHit({
      institution: {
        id: "test-id",
        building_id: "test-building-id",
        municipality: "MUNICIPALITY_KOUTOU",
        building: "テスト",
        institution: "テスト施設",
        institution_size: "INVALID",
        reservation_system: "tokyo-koutou",
      },
    });
    const col = RESERVATION_SEARCH_COLUMNS.find((c) => c.field === "institution_size");
    expect(col?.valueGetter?.(reservationParams(hit))).toBe("");
  });

  it("fetched_atのvalueGetterが取得日時を日本時間の月日と時分で返す", () => {
    const hit = createMockReservationSearchHit();
    const col = RESERVATION_SEARCH_COLUMNS.find((c) => c.field === "fetched_at");
    expect(col?.valueGetter?.(reservationParams(hit, "2025-06-15T01:23:45.000Z"))).toBe(
      "06/15 10:23"
    );
  });

  it("fetched_atのvalueGetterが取得記録のない地区に対して空文字を返す", () => {
    const hit = createMockReservationSearchHit();
    const col = RESERVATION_SEARCH_COLUMNS.find((c) => c.field === "fetched_at");
    expect(col?.valueGetter?.(reservationParams(hit))).toBe("");
  });
});
