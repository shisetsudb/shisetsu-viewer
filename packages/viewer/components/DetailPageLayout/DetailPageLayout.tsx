import {
  Suspense,
  useCallback,
  useState,
  ViewTransition,
  type ChangeEvent,
  type ReactNode,
} from "react";

import { ApiError } from "../../api/client";
import { WIDTHS } from "../../constants/styles";
import { useAuth } from "../../contexts/Auth";
import { FETCH_MORE } from "../../hooks/usePages";
import { Skeleton } from "../Skeleton";
import { Snackbar } from "../Snackbar";
import { Tab } from "../Tab";
import { TabGroup, TabPanel } from "../TabGroup";
import { ErrorBoundary, UNEXPECTED_ERROR_MESSAGE } from "../utils/ErrorBoundary";

import styles from "./DetailPageLayout.module.css";

type Props = {
  resetKey: string;
  title: ReactNode;
  info: ReactNode;
  infoFallback: ReactNode;
  reservation: ReactNode;
  reservationFallback: ReactNode;
};

const renderError = (error: Error) =>
  error instanceof ApiError && error.status === 404 ? (
    <div className={styles["title"]}>
      <h2>施設が見つかりません</h2>
    </div>
  ) : (
    <Snackbar message={UNEXPECTED_ERROR_MESSAGE} open={true} />
  );

// fallback と中身を別々に包む。Suspense ごと包むと同じ要素の update になり、
// Skeleton の大きさから中身の大きさへ伸び縮みして、文字が拡大して見える。
export const DetailPageLayout = ({
  resetKey,
  title,
  info,
  infoFallback,
  reservation,
  reservationFallback,
}: Props) => {
  const [tab, setTab] = useState("institution");
  const {
    userInfo: { anonymous, trial },
  } = useAuth();
  const reservationDisabled = anonymous || trial === "active";

  const handleTabChange = useCallback(
    (_: ChangeEvent<unknown>, newValue: string) => setTab(newValue),
    []
  );

  return (
    <main className={styles["pageBox"]}>
      <ErrorBoundary fallback={renderError} resetKey={resetKey}>
        <div className={styles["title"]}>
          <Suspense
            fallback={
              <ViewTransition>
                <Skeleton height={40} width={WIDTHS.large} />
              </ViewTransition>
            }
          >
            <ViewTransition>{title}</ViewTransition>
          </Suspense>
        </div>
        <TabGroup className={styles["tabGroup"] ?? ""} onChange={handleTabChange} value={tab}>
          <Tab label="施設情報" value="institution" />
          <Tab disabled={reservationDisabled} label="予約状況" value="reservation" />
        </TabGroup>
        <TabPanel className={styles["tabPanel"] ?? ""} currentValue={tab} tabValue="institution">
          <Suspense fallback={<ViewTransition>{infoFallback}</ViewTransition>}>
            <ViewTransition>{info}</ViewTransition>
          </Suspense>
        </TabPanel>
        <TabPanel className={styles["tabPanel"] ?? ""} currentValue={tab} tabValue="reservation">
          {!reservationDisabled && (
            <Suspense fallback={<ViewTransition>{reservationFallback}</ViewTransition>}>
              <ViewTransition update={{ [FETCH_MORE]: "none", default: "auto" }}>
                {reservation}
              </ViewTransition>
            </Suspense>
          )}
        </TabPanel>
      </ErrorBoundary>
    </main>
  );
};
