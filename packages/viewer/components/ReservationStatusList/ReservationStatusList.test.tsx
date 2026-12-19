import { describe, expect, it } from "vitest";

import { ReservationDivision, ReservationStatus } from "../../constants/enums";
import { renderWithProviders, screen } from "../../test/utils/test-utils";
import { getNewlyVacantDivisions } from "../../utils/reservation";
import { ReservationStatusList } from "./ReservationStatusList";

const newSlots = (
  institution: { municipality: string; reservation_system: string },
  reservation: Record<string, string>
) => (
  <ReservationStatusList
    institution={institution}
    newlyVacantDivisions={getNewlyVacantDivisions(institution, {
      reservation,
      is_morning_newly_vacant: true,
      is_afternoon_newly_vacant: false,
      is_evening_newly_vacant: false,
    })}
    reservation={reservation}
  />
);
const texts = () => [...document.querySelectorAll("li")].map((li) => li.textContent);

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

  it("新しく空いた時間帯の、空いている区分にだけ NEW を付ける", async () => {
    await renderWithProviders(
      newSlots(
        { municipality: "MUNICIPALITY_KOUTOU", reservation_system: "tokyo-koutou" },
        {
          [ReservationDivision.MORNING_ONE]: ReservationStatus.VACANT,
          [ReservationDivision.MORNING_TWO]: ReservationStatus.STATUS_1,
          [ReservationDivision.EVENING]: ReservationStatus.VACANT,
        }
      )
    );
    expect(texts()).toEqual(["①空きNEW", "②予約あり", "夜間空き"]);
  });

  it("1 時間ごとの区分は、予約システムの時刻で午前と判定して NEW を付ける", async () => {
    await renderWithProviders(
      newSlots(
        { municipality: "MUNICIPALITY_KATSUSHIKA", reservation_system: "tokyo-katsushika" },
        {
          [ReservationDivision.DIVISION_4]: ReservationStatus.VACANT,
          [ReservationDivision.DIVISION_5]: ReservationStatus.VACANT,
        }
      )
    );
    expect(texts()).toEqual(["11:00-12:00空きNEW", "12:00-13:00空き"]);
  });
});
