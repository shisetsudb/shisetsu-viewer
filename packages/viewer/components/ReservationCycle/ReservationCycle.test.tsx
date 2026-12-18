import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders, screen } from "../../test/utils/test-utils";
import { ReservationCycle } from "./ReservationCycle";

const HALL = {
  seats: 300,
  stage_width: null,
  stage_depth: null,
  is_equipped_acoustic_shell: "",
  piano: "",
  dressing_rooms: null,
  is_equipped_loading_dock: "",
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date("2026-12-20T12:00:00+09:00"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("ReservationCycle", () => {
  it("予約システムの規則から直近の利用月の日程と今の状況を出す", async () => {
    await renderWithProviders(
      <ReservationCycle institution={{ id: "room", reservation_system: "tokyo-ota", hall: null }} />
    );

    await expect.element(screen.getByRole("heading", { name: "予約の日程" })).toBeInTheDocument();
    const rows = screen.getByRole("row");
    await expect.element(rows.nth(1)).toMatchTextContent(/2027年4月\s*抽選受付中/);
    await expect.element(rows.nth(2)).toMatchTextContent(/2027年5月\s*受付前/);
    await expect
      .element(screen.getByRole("link", { name: "公式の案内" }))
      .toHaveAttribute("href", expect.stringContaining("city.ota.tokyo.jp"));
  });

  it("ホールは部屋の種別の上書きを使う", async () => {
    await renderWithProviders(
      <ReservationCycle
        institution={{ id: "room", reservation_system: "tokyo-chuo", hall: HALL }}
      />
    );

    await expect.element(screen.getByRole("row").nth(1)).toMatchTextContent(/2027年7月\s*受付前/);
    await expect
      .element(screen.getByText("ホール全体利用の日程", { exact: false }))
      .toBeInTheDocument();
  });

  it("規則を調べていない部屋の種別では何も出さない", async () => {
    await renderWithProviders(
      <ReservationCycle institution={{ id: "room", reservation_system: "tokyo-ota", hall: HALL }} />
    );

    await expect
      .element(screen.getByRole("heading", { name: "予約の日程" }))
      .not.toBeInTheDocument();
  });

  it("予約システムの既定と日程が違う部屋では何も出さない", async () => {
    await renderWithProviders(
      <ReservationCycle
        institution={{
          id: "c9631780-1ef7-4851-91a1-96323db6fcfb",
          reservation_system: "tokyo-ota",
          hall: null,
        }}
      />
    );

    await expect
      .element(screen.getByRole("heading", { name: "予約の日程" }))
      .not.toBeInTheDocument();
  });

  it("既定と同じ日程だと確かめたホールには表を出す", async () => {
    await renderWithProviders(
      <ReservationCycle
        institution={{
          id: "9893cc29-5607-46ad-a323-9085de7f509d",
          reservation_system: "tokyo-meguro",
          hall: HALL,
        }}
      />
    );

    await expect.element(screen.getByRole("heading", { name: "予約の日程" })).toBeInTheDocument();
    await expect
      .element(screen.getByText("中小企業センターの日程", { exact: false }))
      .toBeInTheDocument();
  });

  it("規則のない予約システムでは何も出さない", async () => {
    await renderWithProviders(
      <ReservationCycle
        institution={{ id: "room", reservation_system: "tokyo-koutou", hall: null }}
      />
    );

    await expect
      .element(screen.getByRole("heading", { name: "予約の日程" }))
      .not.toBeInTheDocument();
  });
});
