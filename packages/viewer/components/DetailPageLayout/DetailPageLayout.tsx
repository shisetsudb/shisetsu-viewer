import {
  Suspense,
  useCallback,
  useState,
  ViewTransition,
  type ChangeEvent,
  type ReactNode,
} from "react";

import { WIDTHS } from "../../constants/styles";
import { useAuth } from "../../contexts/Auth";
import { FETCH_MORE } from "../../hooks/usePages";
import { Skeleton } from "../Skeleton";
import { Tab } from "../Tab";
import { TabGroup, TabPanel } from "../TabGroup";

import styles from "./DetailPageLayout.module.css";

type Props = {
  title: ReactNode;
  info: ReactNode;
  infoFallback: ReactNode;
  reservation: ReactNode;
  reservationFallback: ReactNode;
};

// fallback と中身を別々に包む。Suspense ごと包むと同じ要素の update になり、
// Skeleton の大きさから中身の大きさへ伸び縮みして、文字が拡大して見える。
export const DetailPageLayout = ({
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

  const handleTabChange = useCallback(
    (_: ChangeEvent<unknown>, newValue: string) => setTab(newValue),
    []
  );

  return (
    <main className={styles["pageBox"]}>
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
        <Tab disabled={anonymous || trial} label="予約状況" value="reservation" />
      </TabGroup>
      <TabPanel className={styles["tabPanel"] ?? ""} currentValue={tab} tabValue="institution">
        <Suspense fallback={<ViewTransition>{infoFallback}</ViewTransition>}>
          <ViewTransition>{info}</ViewTransition>
        </Suspense>
      </TabPanel>
      <TabPanel className={styles["tabPanel"] ?? ""} currentValue={tab} tabValue="reservation">
        {!(anonymous || trial) && (
          <Suspense fallback={<ViewTransition>{reservationFallback}</ViewTransition>}>
            <ViewTransition update={{ [FETCH_MORE]: "none", default: "auto" }}>
              {reservation}
            </ViewTransition>
          </Suspense>
        )}
      </TabPanel>
    </main>
  );
};
