import {
  MAX_NOTIFICATION_RULES,
  MUNICIPALITIES,
  type MunicipalityKey,
  type NotificationDivision,
  type NotificationRule,
  type NotificationRules,
  type ReservationSearchHit,
} from "@shisetsu-viewer/shared";
import { Suspense, use, useState, type ChangeEvent } from "react";
import { Link } from "wouter";

import {
  deleteNotificationRules,
  fetchNewVacancies,
  fetchNotificationRules,
  saveNotificationRules,
} from "../api/endpoints";
import { Checkbox } from "../components/Checkbox";
import { CheckboxGroup } from "../components/CheckboxGroup";
import { ROUTES } from "../constants/routes";
import { formatDate } from "../utils/format";
import { RESERVATION_MUNICIPALITIES } from "../utils/municipality";
import { toggleArrayParam } from "../utils/search";

import styles from "./Notifications.module.css";

const WEEKDAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"];
const DIVISION_LABELS: Record<NotificationDivision, string> = {
  morning: "午前",
  afternoon: "午後",
  evening: "夜間",
};

const municipalityLabel = (key: string): string =>
  MUNICIPALITIES[key as MunicipalityKey]?.label ?? key;

const describeRule = (rule: NotificationRule): string =>
  [
    municipalityLabel(rule.municipality),
    rule.weekdays.length > 0
      ? `${rule.weekdays.map((d) => WEEKDAY_LABELS[d]).join("・")}曜`
      : "全曜日",
    rule.divisions.length > 0
      ? rule.divisions.map((d) => DIVISION_LABELS[d]).join("・")
      : "全時間帯",
  ].join(" / ");

const newlyVacantLabels = ({ reservation }: ReservationSearchHit): string =>
  [
    reservation.is_morning_newly_vacant && DIVISION_LABELS.morning,
    reservation.is_afternoon_newly_vacant && DIVISION_LABELS.afternoon,
    reservation.is_evening_newly_vacant && DIVISION_LABELS.evening,
  ]
    .filter(Boolean)
    .join("・");

type Data = {
  rules: Promise<NotificationRules>;
  vacancies: Promise<{ items: ReservationSearchHit[] }>;
};

const load = (): Data => ({ rules: fetchNotificationRules(), vacancies: fetchNewVacancies() });

const NewVacancies = ({ promise }: { promise: Data["vacancies"] }) => {
  const { items } = use(promise);
  if (items.length === 0) return <p>条件に合う新着の空きはありません。</p>;
  return (
    <ul className={styles["list"]}>
      {items.map((hit) => (
        <li className={styles["listItem"]} key={`${hit.institution.id}_${hit.reservation.date}`}>
          {formatDate(hit.reservation.date)}{" "}
          <Link to={ROUTES.detail.replace(":id", hit.institution.id)}>
            {hit.institution.building} {hit.institution.institution}
          </Link>{" "}
          {newlyVacantLabels(hit)}
        </li>
      ))}
    </ul>
  );
};

const RuleEditor = ({ promise, onChange }: { promise: Data["rules"]; onChange: () => void }) => {
  const { items } = use(promise);
  const [municipality, setMunicipality] = useState<string>(RESERVATION_MUNICIPALITIES[0] ?? "");
  const [weekdays, setWeekdays] = useState<string[]>([]);
  const [divisions, setDivisions] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const run = async (action: () => Promise<unknown>) => {
    setPending(true);
    setError(null);
    try {
      await action();
      onChange();
    } catch {
      setError("保存できませんでした。時間をおいてもう一度お試しください。");
    } finally {
      setPending(false);
    }
  };

  const add = () =>
    run(() =>
      saveNotificationRules([
        ...items,
        {
          municipality,
          institution_id: null,
          weekdays: weekdays.map(Number),
          divisions: divisions as NotificationDivision[],
        },
      ])
    );

  return (
    <>
      {items.length === 0 ? (
        <p>条件はまだありません。</p>
      ) : (
        <ul className={styles["list"]}>
          {items.map((rule, index) => (
            <li className={styles["listItem"]} key={describeRule(rule) + String(index)}>
              {describeRule(rule)}{" "}
              <button
                disabled={pending}
                onClick={() => run(() => saveNotificationRules(items.toSpliced(index, 1)))}
                type="button"
              >
                削除
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className={styles["form"]}>
        <label>
          地区{" "}
          <select
            onChange={(e: ChangeEvent<HTMLSelectElement>) => setMunicipality(e.target.value)}
            value={municipality}
          >
            {RESERVATION_MUNICIPALITIES.map((key) => (
              <option key={key} value={key}>
                {municipalityLabel(key)}
              </option>
            ))}
          </select>
        </label>
        <CheckboxGroup
          label="曜日（未選択なら全曜日）"
          onChange={(e) =>
            setWeekdays((v) => toggleArrayParam(v, e.target.value, e.target.checked))
          }
          values={weekdays}
        >
          {WEEKDAY_LABELS.map((label, day) => (
            <Checkbox key={label} label={label} value={String(day)} />
          ))}
        </CheckboxGroup>
        <CheckboxGroup
          label="時間帯（未選択なら全時間帯）"
          onChange={(e) =>
            setDivisions((v) => toggleArrayParam(v, e.target.value, e.target.checked))
          }
          values={divisions}
        >
          {Object.entries(DIVISION_LABELS).map(([value, label]) => (
            <Checkbox key={value} label={label} value={value} />
          ))}
        </CheckboxGroup>
        <div>
          <button
            disabled={pending || items.length >= MAX_NOTIFICATION_RULES}
            onClick={add}
            type="button"
          >
            条件を追加
          </button>{" "}
          {items.length > 0 && (
            <button disabled={pending} onClick={() => run(deleteNotificationRules)} type="button">
              すべての条件を削除
            </button>
          )}
        </div>
        {error && (
          <p className={styles["error"]} role="alert">
            {error}
          </p>
        )}
      </div>
    </>
  );
};

const NotificationsPage = () => {
  const [data, setData] = useState(load);

  return (
    <main className={styles["pageBox"]}>
      <h2>新着の空き</h2>
      <p>
        保存した条件に合い、直近 24
        時間の取得で新しく空いた枠です。予約は各施設の予約システムで行ってください。
      </p>
      <Suspense fallback={<p>読み込み中...</p>}>
        <NewVacancies promise={data.vacancies} />
      </Suspense>
      <h2>条件</h2>
      <Suspense fallback={<p>読み込み中...</p>}>
        <RuleEditor onChange={() => setData(load())} promise={data.rules} />
      </Suspense>
    </main>
  );
};

export default NotificationsPage;
