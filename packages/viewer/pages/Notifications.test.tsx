import type { NotificationRule } from "@shisetsu-viewer/shared";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";

import { worker } from "../test/mocks/browser";
import { createMockReservationDto, createMockReservationSearchHit } from "../test/mocks/data";
import { renderWithProviders, screen } from "../test/utils/test-utils";
import NotificationsPage from "./Notifications";

const BASE = "/api";

let stored: NotificationRule[];
let saved: unknown[];

beforeEach(() => {
  stored = [];
  saved = [];
  worker.use(
    http.get(`${BASE}/v1/me/notification-rules`, () => HttpResponse.json({ items: stored })),
    http.put(`${BASE}/v1/me/notification-rules`, async ({ request }) => {
      const body = (await request.json()) as { items: NotificationRule[] };
      saved.push(body);
      stored = body.items;
      return HttpResponse.json(body);
    }),
    http.delete(`${BASE}/v1/me/notification-rules`, () => {
      stored = [];
      return new HttpResponse(null, { status: 204 });
    }),
    http.get(`${BASE}/v1/me/new-vacancies`, () =>
      HttpResponse.json({
        items:
          stored.length === 0
            ? []
            : [
                createMockReservationSearchHit({
                  reservation: createMockReservationDto({
                    date: "2024-10-01",
                    is_morning_newly_vacant: true,
                    is_evening_newly_vacant: true,
                  }),
                }),
              ],
      })
    )
  );
});

const koutouSaturdayEvening: NotificationRule = {
  municipality: "MUNICIPALITY_KOUTOU",
  institution_id: null,
  weekdays: [6],
  divisions: ["evening"],
};

describe("新着の空きページ", () => {
  it("条件が無ければ、その旨を表示する", async () => {
    await renderWithProviders(<NotificationsPage />);

    await expect.element(screen.getByText("条件はまだありません。")).toBeInTheDocument();
    await expect
      .element(screen.getByText("条件に合う新着の空きはありません。"))
      .toBeInTheDocument();
  });

  it("保存済みの条件と、条件に合う新着の空きを表示する", async () => {
    stored = [koutouSaturdayEvening];
    await renderWithProviders(<NotificationsPage />);

    await expect
      .element(screen.getByText("江東区 / 土曜 / 夜間", { exact: false }))
      .toBeInTheDocument();
    await expect
      .element(screen.getByRole("link", { name: "テスト文化センター 音楽練習室A" }))
      .toHaveAttribute("href", "/institution/b3ed861c-c057-4b71-8678-93b7fea06202");
    await expect.element(screen.getByText("午前・夜間", { exact: false })).toBeInTheDocument();
  });

  it("選んだ地区・曜日・時間帯で条件を追加する", async () => {
    await renderWithProviders(<NotificationsPage />);

    await screen.getByRole("combobox", { name: "地区" }).selectOptions("MUNICIPALITY_KOUTOU");
    await screen.getByRole("checkbox", { name: "土" }).click();
    await screen.getByRole("checkbox", { name: "夜間" }).click();
    await screen.getByRole("button", { name: "条件を追加" }).click();

    await expect
      .element(screen.getByText("江東区 / 土曜 / 夜間", { exact: false }))
      .toBeInTheDocument();
    expect(saved).toEqual([{ items: [koutouSaturdayEvening] }]);
  });

  it("条件を個別に消すと、残りを保存し直す", async () => {
    const other = { ...koutouSaturdayEvening, weekdays: [], divisions: [] };
    stored = [koutouSaturdayEvening, other];
    await renderWithProviders(<NotificationsPage />);

    await screen.getByRole("button", { name: "削除" }).first().click();

    await expect
      .element(screen.getByText("江東区 / 土曜 / 夜間", { exact: false }))
      .not.toBeInTheDocument();
    expect(saved).toEqual([{ items: [other] }]);
  });

  it("すべての条件を削除できる", async () => {
    stored = [koutouSaturdayEvening];
    await renderWithProviders(<NotificationsPage />);

    await screen.getByRole("button", { name: "すべての条件を削除" }).click();

    await expect.element(screen.getByText("条件はまだありません。")).toBeInTheDocument();
  });

  it("保存に失敗したら知らせる", async () => {
    worker.use(
      http.put(`${BASE}/v1/me/notification-rules`, () =>
        HttpResponse.json({ error: "rate limit exceeded" }, { status: 429 })
      )
    );
    await renderWithProviders(<NotificationsPage />);

    await screen.getByRole("button", { name: "条件を追加" }).click();

    await expect.element(screen.getByRole("alert")).toBeInTheDocument();
  });
});
