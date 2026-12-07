import { describe, it, expect } from "vitest";

import { renderWithProviders, screen } from "../../test/utils/test-utils";
import { AuthGuard, TRIAL_EXPIRED_MESSAGE } from "./AuthGuard";

describe("AuthGuard Component", () => {
  it("認証状態の取得中は保護されたページを表示しない", async () => {
    await renderWithProviders(<AuthGuard Component={<div>保護されたページ</div>} />, {
      authConfig: { pending: true },
    });

    await expect.element(screen.getByText("保護されたページ")).not.toBeInTheDocument();
  });

  it("anonymous=trueの場合にトップページへリダイレクトする", async () => {
    await renderWithProviders(<AuthGuard Component={<div>保護されたページ</div>} />, {
      initialEntries: ["/protected"],
      route: "/protected",
      authConfig: {
        userInfo: { anonymous: true, trial: "none" },
      },
    });

    await expect.element(screen.getByText("保護されたページ")).not.toBeInTheDocument();
  });

  it("trial が期限切れの場合、保護されたページの代わりに終了の案内を表示する", async () => {
    await renderWithProviders(<AuthGuard Component={<div>保護されたページ</div>} />, {
      initialEntries: ["/protected"],
      route: "/protected",
      authConfig: {
        userInfo: { anonymous: true, trial: "expired" },
      },
    });

    await expect.element(screen.getByText(TRIAL_EXPIRED_MESSAGE)).toBeInTheDocument();
    await expect.element(screen.getByText("保護されたページ")).not.toBeInTheDocument();
  });

  it("anonymous=falseの場合にラップされたComponentをレンダリングする", async () => {
    await renderWithProviders(<AuthGuard Component={<div>保護されたページ</div>} />, {
      authConfig: {
        userInfo: { anonymous: false, trial: "none" },
      },
    });

    await expect.element(screen.getByText("保護されたページ")).toBeInTheDocument();
  });
});
