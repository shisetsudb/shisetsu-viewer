import {
  MUNICIPALITIES,
  getReservationSystem,
  getRoomKind,
  resolveRoomKindRule,
  type AccessRule,
  type InstitutionDetail,
  type OutsiderAccess,
} from "@shisetsu-viewer/shared";
import { Fragment } from "react";

import styles from "./ReservationEligibility.module.css";

const VERDICTS: Record<OutsiderAccess, string> = {
  allowed: "の人も申し込める",
  limited: "の人は条件つき",
  denied: "の人は申し込めない",
};

const formatCheckedAt = (date: string) => date.replaceAll("-", "/");

const describe = (rule: AccessRule, outsiders: string) =>
  `${outsiders}${VERDICTS[rule.outsiders]}。${rule.detail}`;

export const ReservationEligibility = ({
  institution,
}: {
  institution: Pick<InstitutionDetail, "reservation_system" | "hall">;
}) => {
  const system = institution.reservation_system
    ? getReservationSystem(institution.reservation_system)
    : undefined;
  const eligibility = resolveRoomKindRule(system?.eligibility, getRoomKind(institution));
  if (!system || !eligibility) return null;

  const outsiders = `${MUNICIPALITIES[system.municipality].label}外`;

  return (
    <section aria-labelledby="reservation-eligibility" className={styles["section"]}>
      <h3 className={styles["heading"]} id="reservation-eligibility">
        予約できる人
      </h3>
      <dl className={styles["list"]}>
        <dt className={styles["term"]}>抽選</dt>
        <dd className={styles["description"]}>{describe(eligibility.lottery, outsiders)}</dd>
        <dt className={styles["term"]}>先着</dt>
        <dd className={styles["description"]}>{describe(eligibility.firstCome, outsiders)}</dd>
        {eligibility.registration && (
          <>
            <dt className={styles["term"]}>登録</dt>
            <dd className={styles["description"]}>{eligibility.registration}</dd>
          </>
        )}
      </dl>
      <p className={styles["caption"]}>
        {eligibility.note && `${eligibility.note}。`}
        {[eligibility.sourceUrl, ...(eligibility.relatedUrls ?? [])].map((url, index) => (
          <Fragment key={url}>
            {index > 0 && "・"}
            <a href={url} rel="noreferrer" target="_blank">
              {index === 0 ? "公式の案内" : "関連する案内"}
            </a>
          </Fragment>
        ))}
        （{formatCheckedAt(eligibility.checkedAt)} 確認）
      </p>
    </section>
  );
};
