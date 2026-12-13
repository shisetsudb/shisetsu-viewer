import type { InstitutionDetail, ReservationDto } from "@shisetsu-viewer/shared";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { worker } from "../test/mocks/browser";
import {
  createMockInstitutionDetail,
  createMockReservationDto,
  createMockReservationsPage,
  MOCK_BUILDING_ID,
} from "../test/mocks/data";
import { renderWithProviders, screen } from "../test/utils/test-utils";
import DetailPage from "./Detail";

const BASE = "/api";

const mockIsMobile = vi.hoisted(() => ({ value: false }));
vi.mock("../hooks/useIsMobile", () => ({
  useIsMobile: () => mockIsMobile.value,
}));

const VALID_UUID = "b3ed861c-c057-4b71-8678-93b7fea06202";
const FAKE_NOW = new Date("2025-06-15T12:00:00+09:00");

beforeEach(() => {
  mockIsMobile.value = false;
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(FAKE_NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

const defaultDetail = createMockInstitutionDetail();

const useMswDetailMock = (
  detail: InstitutionDetail = defaultDetail,
  reservationItems: ReservationDto[] = [],
  options?: { reservationDelay?: number; detailError?: boolean; reservationError?: boolean }
) => {
  worker.use(
    http.get(`${BASE}/v1/institutions/:id/reservations`, async () => {
      if (options?.reservationError) {
        return new HttpResponse("GraphQL error", { status: 500 });
      }
      if (options?.reservationDelay) {
        await new Promise((resolve) => setTimeout(resolve, options.reservationDelay));
      }
      return HttpResponse.json(createMockReservationsPage(reservationItems));
    }),
    http.get(`${BASE}/v1/institutions/:id`, () => {
      if (options?.detailError) {
        return new HttpResponse("Network error", { status: 500 });
      }
      return HttpResponse.json(detail);
    })
  );
};

describe("Detail Page", () => {
  describe("無効なUUID", () => {
    it("無効なUUIDの場合、トップページにリダイレクトする", async () => {
      await renderWithProviders(<DetailPage />, {
        initialEntries: ["/institution/not-a-uuid"],
        route: "/institution/:id",
      });

      await expect.element(screen.getByText("施設情報")).not.toBeInTheDocument();
      await expect.element(screen.getByText("予約状況")).not.toBeInTheDocument();
    });
  });

  describe("有効なUUID", () => {
    it("見出しに施設名を、その上のパンくずに地区と建物名を表示する", async () => {
      useMswDetailMock();

      await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
      });

      await expect
        .element(screen.getByRole("heading", { name: "音楽練習室A" }))
        .toBeInTheDocument();
    });

    it("パンくずの建物名から建物ページへ移れる", async () => {
      useMswDetailMock();

      await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
      });

      const breadcrumbs = screen.getByRole("navigation", { name: "パンくずリスト" });
      await expect.element(breadcrumbs).toHaveTextContent("江東区テスト文化センター");
      await expect
        .element(breadcrumbs.getByRole("link", { name: "テスト文化センター" }))
        .toHaveAttribute("href", `/building/${MOCK_BUILDING_ID}`);
    });

    it("website_urlがある場合にリンクアイコンが表示される", async () => {
      useMswDetailMock(createMockInstitutionDetail({ website_url: "https://example.com" }));

      await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
      });

      await vi.waitFor(() => {
        const link = document.querySelector('a[href="https://example.com"]');
        expect(link).not.toBeNull();
      });
    });

    it("building/institutionが空の場合でも表示される", async () => {
      useMswDetailMock(createMockInstitutionDetail({ building: "", institution: "" }));

      await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
      });

      await expect.element(screen.getByRole("heading", { level: 2 })).toBeInTheDocument();
    });

    it("「施設情報」タブがデフォルトでアクティブである", async () => {
      useMswDetailMock();

      await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
      });

      const institutionTab = screen.getByRole("tab", { name: "施設情報" });
      await expect.element(institutionTab).toHaveAttribute("aria-selected", "true");
    });

    it("施設の詳細情報のInput項目を表示する", async () => {
      useMswDetailMock();

      await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
      });

      await expect.element(screen.getByText("定員（人）")).toBeInTheDocument();

      await expect.element(screen.getByText("面積（㎡）")).toBeInTheDocument();
      await expect.element(screen.getByText("利用料金（平日）")).toBeInTheDocument();
      await expect.element(screen.getByText("利用料金（休日）")).toBeInTheDocument();
      await expect.element(screen.getByText("弦楽器")).toBeInTheDocument();
      await expect.element(screen.getByText("木管楽器")).toBeInTheDocument();
      await expect.element(screen.getByText("金管楽器")).toBeInTheDocument();
      await expect.element(screen.getByText("打楽器")).toBeInTheDocument();
      await expect.element(screen.getByText("譜面台")).toBeInTheDocument();
      await expect.element(screen.getByText("ピアノ")).toBeInTheDocument();
      await expect.element(screen.getByText("住所")).toBeInTheDocument();
      await expect.element(screen.getByText("抽選期間")).toBeInTheDocument();
      await expect.element(screen.getByText("備考")).toBeInTheDocument();
    });
  });

  describe("ホール", () => {
    it("ホールなら客席数と舞台などを出す", async () => {
      useMswDetailMock(
        createMockInstitutionDetail({
          hall: {
            seats: 341,
            stage_width: 14,
            stage_depth: 9,
            is_equipped_acoustic_shell: "EQUIPMENT_DIVISION_EQUIPPED",
            piano: "スタインウェイ D-274",
            dressing_rooms: 2,
            is_equipped_loading_dock: "EQUIPMENT_DIVISION_UNKNOWN",
          },
        })
      );

      await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
      });

      await expect.element(screen.getByLabelText("客席数（席）")).toHaveValue("341");
      await expect.element(screen.getByLabelText("舞台")).toHaveValue("間口 14m × 奥行 9m");
      await expect.element(screen.getByLabelText("反響板")).toHaveValue("あり");
      await expect
        .element(screen.getByLabelText("ピアノ（機種）"))
        .toHaveValue("スタインウェイ D-274");
    });

    it("ホールでなければホールの欄を出さない", async () => {
      useMswDetailMock();

      await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
      });

      await expect.element(screen.getByLabelText("練習利用")).toHaveValue("利用可");
      expect(document.body.textContent).not.toContain("客席数");
    });
  });

  describe("認証状態による「予約状況」タブの制御", () => {
    it("anonymousユーザーの場合、「予約状況」タブが無効になる", async () => {
      useMswDetailMock();

      await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
        authConfig: { userInfo: { anonymous: true, trial: "none" } },
      });

      const reservationTab = screen.getByRole("tab", { name: "予約状況" });
      await expect.element(reservationTab).toBeDisabled();
    });

    it("trialユーザーの場合、「予約状況」タブが無効になる", async () => {
      useMswDetailMock();

      await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
        authConfig: { userInfo: { anonymous: false, trial: "active" } },
      });

      const reservationTab = screen.getByRole("tab", { name: "予約状況" });
      await expect.element(reservationTab).toBeDisabled();
    });

    it("認証済みユーザーの場合、「予約状況」タブが有効になる", async () => {
      useMswDetailMock();

      await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
        authConfig: { userInfo: { anonymous: false, trial: "none" } },
      });

      const reservationTab = screen.getByRole("tab", { name: "予約状況" });
      await expect.element(reservationTab).toBeEnabled();
    });
  });

  describe("予約状況タブ", () => {
    it("予約状況タブをクリックすると予約テーブルが表示される", async () => {
      const dto1 = createMockReservationDto();
      const dto2 = createMockReservationDto({
        date: "2025-06-20",
        reservation: {
          RESERVATION_DIVISION_MORNING: "RESERVATION_STATUS_STATUS_1",
          RESERVATION_DIVISION_AFTERNOON: "RESERVATION_STATUS_VACANT",
          RESERVATION_DIVISION_EVENING: "RESERVATION_STATUS_STATUS_2",
        },
        updated_at: "2025-06-19T12:00:00",
      });

      useMswDetailMock(defaultDetail, [dto1, dto2]);

      const { user } = await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
        authConfig: { userInfo: { anonymous: false, trial: "none" } },
      });

      await expect
        .element(screen.getByRole("heading", { name: "音楽練習室A" }))
        .toBeInTheDocument();

      await user.click(screen.getByRole("tab", { name: "予約状況" }));

      await expect.element(screen.getByText("日付")).toBeInTheDocument();
      await expect.element(screen.getByText("取得日時")).toBeInTheDocument();
      await expect.element(screen.getByText("更新日時")).toBeInTheDocument();
    });

    it("施設の予約システムの最終取得日時を各行に表示し、同じ自治体の別の予約システムの日時は出さない", async () => {
      useMswDetailMock(
        createMockInstitutionDetail({
          municipality: "MUNICIPALITY_KITA",
          reservation_system: "tokyo-kita-cocokita",
        }),
        [createMockReservationDto(), createMockReservationDto({ date: "2025-06-20" })]
      );
      worker.use(
        http.get(`${BASE}/v1/scrape-runs`, () =>
          HttpResponse.json({
            items: [
              {
                reservation_system: "tokyo-kita",
                municipality: "MUNICIPALITY_KITA",
                fetched_at: "2025-06-15T01:23:45.000Z",
              },
              {
                reservation_system: "tokyo-kita-cocokita",
                municipality: "MUNICIPALITY_KITA",
                fetched_at: "2025-06-14T00:00:00.000Z",
              },
            ],
          })
        )
      );

      const { user } = await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
        authConfig: { userInfo: { anonymous: false, trial: "none" } },
      });

      await user.click(screen.getByRole("tab", { name: "予約状況" }));

      await expect.element(screen.getByText("06/14 09:00").nth(1)).toBeInTheDocument();
      expect(screen.getByText("06/15 10:23").elements()).toHaveLength(0);
    });

    it("予約クエリの startDate にレンダ時点の本日を渡す", async () => {
      let capturedStartDate: string | null = null;
      worker.use(
        http.get(`${BASE}/v1/institutions/:id`, () => HttpResponse.json(defaultDetail)),
        http.get(`${BASE}/v1/institutions/:id/reservations`, ({ request }) => {
          capturedStartDate = new URL(request.url).searchParams.get("startDate");
          return HttpResponse.json(createMockReservationsPage([]));
        })
      );

      const { user } = await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
        authConfig: { userInfo: { anonymous: false, trial: "none" } },
      });

      await expect
        .element(screen.getByRole("heading", { name: "音楽練習室A" }))
        .toBeInTheDocument();

      await user.click(screen.getByRole("tab", { name: "予約状況" }));

      await vi.waitFor(() => {
        expect(capturedStartDate).toBe("2025-06-15");
      });
    });

    it("予約データが空の場合、データなしメッセージを表示する", async () => {
      useMswDetailMock(defaultDetail, []);

      const { user } = await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
        authConfig: { userInfo: { anonymous: false, trial: "none" } },
      });

      await expect
        .element(screen.getByRole("heading", { name: "音楽練習室A" }))
        .toBeInTheDocument();

      await user.click(screen.getByRole("tab", { name: "予約状況" }));

      await expect.element(screen.getByText("表示するデータが存在しません")).toBeInTheDocument();
    });

    it("予約状況除外対象の自治体の場合、データなしメッセージを表示する", async () => {
      useMswDetailMock(createMockInstitutionDetail({ municipality: "MUNICIPALITY_SUGINAMI" }), [
        createMockReservationDto(),
      ]);

      const { user } = await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
        authConfig: { userInfo: { anonymous: false, trial: "none" } },
      });

      await expect
        .element(screen.getByRole("heading", { name: "音楽練習室A" }))
        .toBeInTheDocument();

      await user.click(screen.getByRole("tab", { name: "予約状況" }));

      await expect.element(screen.getByText("表示するデータが存在しません")).toBeInTheDocument();
    });

    it("予約データ取得中にスピナーを表示する", async () => {
      useMswDetailMock(defaultDetail, [], { reservationDelay: 60000 });

      const { user } = await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
        authConfig: { userInfo: { anonymous: false, trial: "none" } },
      });

      await expect
        .element(screen.getByRole("heading", { name: "音楽練習室A" }))
        .toBeInTheDocument();

      await user.click(screen.getByRole("tab", { name: "予約状況" }));

      await expect
        .element(screen.getByRole("progressbar", { name: "読み込み中" }))
        .toBeInTheDocument();
    });

    it("予約データの取得に失敗した場合、汎用のエラーメッセージを表示する", async () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      useMswDetailMock(defaultDetail, [], { reservationError: true });

      const { user } = await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
        authConfig: { userInfo: { anonymous: false, trial: "none" } },
      });

      await expect
        .element(screen.getByRole("heading", { name: "音楽練習室A" }))
        .toBeInTheDocument();

      await user.click(screen.getByRole("tab", { name: "予約状況" }));

      await expect
        .element(
          screen.getByText(
            "予期せぬエラーが発生しました。再読み込みしてください。何度も発生する場合は管理者にお問い合わせください。"
          )
        )
        .toBeInTheDocument();

      consoleSpy.mockRestore();
      consoleLogSpy.mockRestore();
    });

    it("施設詳細の取得がサーバーエラーで失敗した場合、汎用のエラーメッセージを表示する", async () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      useMswDetailMock(defaultDetail, [], { detailError: true });

      await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
        authConfig: { userInfo: { anonymous: false, trial: "none" } },
      });

      await expect
        .element(
          screen.getByText(
            "予期せぬエラーが発生しました。再読み込みしてください。何度も発生する場合は管理者にお問い合わせください。"
          )
        )
        .toBeInTheDocument();
      await expect.element(screen.getByText("施設が見つかりません")).not.toBeInTheDocument();

      consoleSpy.mockRestore();
      consoleLogSpy.mockRestore();
    });

    it("存在しない施設の場合、見つからない旨をページ内に表示し、タブを出さない", async () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      worker.use(
        http.get(
          `${BASE}/v1/institutions/:id`,
          () => new HttpResponse("institution not found", { status: 404 })
        )
      );

      await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
      });

      await expect
        .element(screen.getByRole("heading", { name: "施設が見つかりません" }))
        .toBeInTheDocument();
      await expect.element(screen.getByRole("tab", { name: "施設情報" })).not.toBeInTheDocument();
      await expect.element(screen.getByRole("alert")).not.toBeInTheDocument();

      consoleSpy.mockRestore();
      consoleLogSpy.mockRestore();
    });
  });

  describe("モバイル予約カードビュー", () => {
    beforeEach(() => {
      mockIsMobile.value = true;
    });

    afterEach(() => {
      mockIsMobile.value = false;
    });

    it("モバイルで予約データがカード形式で表示される", async () => {
      const dto1 = createMockReservationDto();
      const dto2 = createMockReservationDto({
        date: "2025-06-20",
        reservation: {
          RESERVATION_DIVISION_MORNING: "RESERVATION_STATUS_STATUS_1",
          RESERVATION_DIVISION_AFTERNOON: "RESERVATION_STATUS_VACANT",
        },
        updated_at: "2025-06-19T12:00:00",
      });

      useMswDetailMock(defaultDetail, [dto1, dto2]);

      const { user } = await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
        authConfig: { userInfo: { anonymous: false, trial: "none" } },
      });

      await expect
        .element(screen.getByRole("heading", { name: "音楽練習室A" }))
        .toBeInTheDocument();

      await user.click(screen.getByRole("tab", { name: "予約状況" }));

      await expect.element(screen.getByText("更新 09/30 21:00")).toBeInTheDocument();
      await expect.element(screen.getByText("更新 06/19 21:00")).toBeInTheDocument();
    });
  });

  describe("タブ切り替え", () => {
    it("タブをクリックするとタブが切り替わる", async () => {
      useMswDetailMock(defaultDetail, []);

      const { user } = await renderWithProviders(<DetailPage />, {
        initialEntries: [`/institution/${VALID_UUID}`],
        route: "/institution/:id",
        authConfig: { userInfo: { anonymous: false, trial: "none" } },
      });

      const institutionTab = screen.getByRole("tab", { name: "施設情報" });
      const reservationTab = screen.getByRole("tab", { name: "予約状況" });
      await expect.element(institutionTab).toHaveAttribute("aria-selected", "true");
      await expect.element(reservationTab).toHaveAttribute("aria-selected", "false");

      await user.click(reservationTab);

      await expect.element(reservationTab).toHaveAttribute("aria-selected", "true");
      await expect.element(institutionTab).toHaveAttribute("aria-selected", "false");
    });
  });
});
