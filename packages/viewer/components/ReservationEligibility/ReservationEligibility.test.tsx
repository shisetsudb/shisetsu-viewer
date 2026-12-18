import { describe, expect, it } from "vitest";

import { renderWithProviders, screen } from "../../test/utils/test-utils";
import { ReservationEligibility } from "./ReservationEligibility";

const HALL = {
  seats: 300,
  stage_width: null,
  stage_depth: null,
  is_equipped_acoustic_shell: "",
  piano: "",
  dressing_rooms: null,
  is_equipped_loading_dock: "",
};

describe("ReservationEligibility", () => {
  it("自治体の外に住む人が抽選と先着に申し込めるかを出す", async () => {
    await renderWithProviders(
      <ReservationEligibility
        institution={{ reservation_system: "kanagawa-kawasaki", hall: null }}
      />
    );

    await expect.element(screen.getByRole("heading", { name: "予約できる人" })).toBeInTheDocument();
    await expect
      .element(screen.getByText("川崎市外の人は申し込めない", { exact: false }))
      .toBeInTheDocument();
    await expect
      .element(screen.getByText("川崎市外の人も申し込める", { exact: false }))
      .toBeInTheDocument();
    await expect
      .element(screen.getByRole("link", { name: "公式の案内" }))
      .toHaveAttribute("href", expect.stringContaining("city.kawasaki.jp"));
    await expect.element(screen.getByRole("link", { name: "関連する案内" })).toBeInTheDocument();
  });

  it("ホールは部屋の種別の上書きを使う", async () => {
    await renderWithProviders(
      <ReservationEligibility institution={{ reservation_system: "tokyo-edogawa", hall: HALL }} />
    );

    await expect
      .element(screen.getByText("ホール利用の抽選は", { exact: false }))
      .toBeInTheDocument();
  });

  it("条件を調べていない部屋の種別では何も出さない", async () => {
    await renderWithProviders(
      <ReservationEligibility institution={{ reservation_system: "tokyo-ota", hall: HALL }} />
    );

    await expect
      .element(screen.getByRole("heading", { name: "予約できる人" }))
      .not.toBeInTheDocument();
  });

  it("条件のない予約システムでは何も出さない", async () => {
    await renderWithProviders(
      <ReservationEligibility institution={{ reservation_system: "tokyo-koutou", hall: null }} />
    );

    await expect
      .element(screen.getByRole("heading", { name: "予約できる人" }))
      .not.toBeInTheDocument();
  });
});
