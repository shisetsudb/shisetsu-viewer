import { describe, expect, it } from "vitest";

import { ReservationDivision, ReservationStatus } from "../../constants/enums";
import { renderWithProviders, screen } from "../../test/utils/test-utils";
import { ReservationStatusList } from "./ReservationStatusList";

describe("ReservationStatusList", () => {
  it("区分を午前・午後・夜間の順に、区分名とステータスの組で並べる", async () => {
    await renderWithProviders(
      <ReservationStatusList
        institution={{ municipality: "MUNICIPALITY_KOUTOU", reservation_system: "tokyo-koutou" }}
        reservation={{
          [ReservationDivision.EVENING]: ReservationStatus.VACANT,
          [ReservationDivision.MORNING]: ReservationStatus.STATUS_1,
          [ReservationDivision.AFTERNOON]: ReservationStatus.VACANT,
        }}
      />
    );

    const items = document.querySelectorAll("li");
    expect([...items].map((li) => li.textContent)).toEqual([
      "午前予約あり",
      "午後空き",
      "夜間空き",
    ]);
  });

  it("空きの区分だけを強調する", async () => {
    await renderWithProviders(
      <ReservationStatusList
        institution={{ municipality: "MUNICIPALITY_KOUTOU", reservation_system: "tokyo-koutou" }}
        reservation={{
          [ReservationDivision.MORNING]: ReservationStatus.VACANT,
          [ReservationDivision.AFTERNOON]: ReservationStatus.STATUS_1,
        }}
      />
    );

    const [morning, afternoon] = document.querySelectorAll("li");
    expect(morning?.className).toContain("vacant");
    expect(afternoon?.className).not.toContain("vacant");
  });

  it("施設単位の区分ラベルを優先する", async () => {
    await renderWithProviders(
      <ReservationStatusList
        institution={{
          municipality: "MUNICIPALITY_KITA",
          reservation_system: "tokyo-kita",
          division_labels: { [ReservationDivision.MORNING]: "9:00-11:30" },
        }}
        reservation={{ [ReservationDivision.MORNING]: ReservationStatus.VACANT }}
      />
    );

    await expect.element(screen.getByText("9:00-11:30")).toBeInTheDocument();
  });

  it("同じ自治体でも予約システムのラベルで出す", async () => {
    await renderWithProviders(
      <ReservationStatusList
        institution={{
          municipality: "MUNICIPALITY_KITA",
          reservation_system: "tokyo-kita-cocokita",
        }}
        reservation={{ [ReservationDivision.MORNING]: ReservationStatus.VACANT }}
      />
    );

    const items = document.querySelectorAll("li");
    expect([...items].map((li) => li.textContent)).toEqual(["9:00-11:45○"]);
  });

  it("新しく空いた区分にだけ NEW を付け、前から空いている区分には付けない", async () => {
    await renderWithProviders(
      <ReservationStatusList
        institution={{
          municipality: "MUNICIPALITY_KATSUSHIKA",
          reservation_system: "tokyo-katsushika",
        }}
        newlyVacantDivisions={new Set([ReservationDivision.DIVISION_4])}
        reservation={{
          [ReservationDivision.DIVISION_2]: ReservationStatus.VACANT,
          [ReservationDivision.DIVISION_4]: ReservationStatus.VACANT,
        }}
      />
    );

    const items = document.querySelectorAll("li");
    expect([...items].map((li) => li.textContent)).toEqual([
      "9:00-10:00空き",
      "11:00-12:00空きNEW",
    ]);
  });
});
