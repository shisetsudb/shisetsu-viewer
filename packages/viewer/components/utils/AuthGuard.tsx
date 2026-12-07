import { Redirect } from "wouter";

import { ROUTES } from "../../constants/routes";
import { useAuth } from "../../contexts/Auth";

import styles from "./AuthGuard.module.css";

export const TRIAL_EXPIRED_MESSAGE =
  "トライアル期間（7 日間）が終了しました。引き続き予約検索を使う場合は、管理人までご連絡ください。";

export const AuthGuard = ({ Component }: { Component: React.ReactNode }): React.ReactNode => {
  const {
    userInfo: { anonymous, trial },
  } = useAuth();

  if (trial === "expired") {
    return (
      <main className={styles["pageBox"]}>
        <p>{TRIAL_EXPIRED_MESSAGE}</p>
      </main>
    );
  }

  if (anonymous) {
    return <Redirect to={ROUTES.top} replace />;
  }

  return Component;
};
