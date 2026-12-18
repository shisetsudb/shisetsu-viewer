import type { Hall, InstitutionDetail } from "@shisetsu-viewer/shared";
import { formatISO } from "date-fns";
import { use, useCallback, type ReactNode } from "react";
import { Redirect, useParams } from "wouter";

import { fetchInstitutionDetail, fetchInstitutionReservations } from "../api/endpoints";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { DetailPageLayout } from "../components/DetailPageLayout";
import { IconButton } from "../components/IconButton";
import { OpenInNewIcon } from "../components/icons";
import { Input } from "../components/Input";
import { ReservationCycle } from "../components/ReservationCycle";
import { ReservationEligibility } from "../components/ReservationEligibility";
import { Skeleton } from "../components/Skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from "../components/Table";
import { ROUTES } from "../constants/routes";
import { useCachedPromise } from "../hooks/useCachedPromise";
import { useInfiniteScroll } from "../hooks/useInfiniteScroll";
import { useIsMobile } from "../hooks/useIsMobile";
import { usePages } from "../hooks/usePages";
import { useScrapeRuns } from "../hooks/useScrapeRuns";
import { useToday } from "../hooks/useToday";
import { AvailabilityDivisionMap, EquipmentDivisionMap } from "../utils/enums";
import { formatMonthDate, formatShortDatetime } from "../utils/format";
import { isValidUuid } from "../utils/id";
import { formatStage, formatUsageFee } from "../utils/institution";
import {
  getReservationDivisionLabel,
  getReservationStatusLabel,
  isReservationExcluded,
  SupportedMunicipalityMap,
} from "../utils/municipality";
import { findFetchedAt, sortByReservationDivision } from "../utils/reservation";

import styles from "./Detail.module.css";

const HallRows = ({ hall }: { hall: Hall }) => (
  <>
    <div className={styles["institutionRow"]}>
      <Input label="客席数（席）" readOnly={true} size="small" value={hall.seats} />
      <Input label="舞台" readOnly={true} size="medium" value={formatStage(hall)} />
      <Input
        label="反響板"
        readOnly={true}
        size="small"
        value={EquipmentDivisionMap[hall.is_equipped_acoustic_shell]}
      />
    </div>
    <div className={styles["institutionRow"]}>
      <Input label="ピアノ（機種）" readOnly={true} size="medium" value={hall.piano} />
      <Input
        label="楽屋（室）"
        readOnly={true}
        size="small"
        value={hall.dressing_rooms ?? undefined}
      />
      <Input
        label="搬入口"
        readOnly={true}
        size="small"
        value={EquipmentDivisionMap[hall.is_equipped_loading_dock]}
      />
    </div>
  </>
);

const InstitutionTab = ({
  institution,
  loading,
}: {
  institution: InstitutionDetail | undefined;
  loading: boolean;
}) => {
  return (
    <div className={styles["institutionContainer"]}>
      <div className={styles["institutionLeftArea"]}>
        <div className={styles["institutionRow"]}>
          <Input
            label="定員（人）"
            loading={loading}
            readOnly={true}
            size="small"
            value={institution?.capacity ?? undefined}
          />
          <Input
            label="面積（㎡）"
            loading={loading}
            readOnly={true}
            size="small"
            value={institution?.area ?? undefined}
          />
          <Input
            label="練習利用"
            loading={loading}
            readOnly={true}
            size="small"
            value={AvailabilityDivisionMap[institution?.is_available_practice ?? ""]}
          />
        </div>
        {institution?.hall && <HallRows hall={institution.hall} />}
        <div className={styles["institutionRow"]}>
          <Input
            label="利用料金（平日）"
            loading={loading}
            readOnly={true}
            size="full"
            value={formatUsageFee(institution, institution?.weekday_usage_fee)}
          />
        </div>
        <div className={styles["institutionRow"]}>
          <Input
            label="利用料金（休日）"
            loading={loading}
            readOnly={true}
            size="full"
            value={formatUsageFee(institution, institution?.holiday_usage_fee)}
          />
        </div>
        <div className={styles["institutionRow"]}>
          <Input
            label="弦楽器"
            loading={loading}
            readOnly={true}
            size="small"
            value={AvailabilityDivisionMap[institution?.is_available_strings ?? ""]}
          />
          <Input
            label="木管楽器"
            loading={loading}
            readOnly={true}
            size="small"
            value={AvailabilityDivisionMap[institution?.is_available_woodwind ?? ""]}
          />
          <Input
            label="金管楽器"
            loading={loading}
            readOnly={true}
            size="small"
            value={AvailabilityDivisionMap[institution?.is_available_brass ?? ""]}
          />
          <Input
            label="打楽器"
            loading={loading}
            readOnly={true}
            size="small"
            value={AvailabilityDivisionMap[institution?.is_available_percussion ?? ""]}
          />
        </div>
        <div className={styles["institutionRow"]}>
          <Input
            label="譜面台"
            loading={loading}
            readOnly={true}
            size="small"
            value={EquipmentDivisionMap[institution?.is_equipped_music_stand ?? ""]}
          />
          <Input
            label="ピアノ"
            loading={loading}
            readOnly={true}
            size="small"
            value={EquipmentDivisionMap[institution?.is_equipped_piano ?? ""]}
          />
        </div>
        <div className={styles["institutionRow"]}>
          <Input
            label="住所"
            loading={loading}
            readOnly={true}
            size="medium"
            value={institution?.address}
          />
          <Input
            label="抽選期間"
            loading={loading}
            readOnly={true}
            size="large"
            value={institution?.lottery_period}
          />
        </div>
        <div className={styles["institutionRow"]}>
          <Input
            label="備考"
            loading={loading}
            multiline={true}
            readOnly={true}
            size="full"
            value={institution?.note}
          />
        </div>
        {institution && <ReservationCycle institution={institution} />}
        {institution && <ReservationEligibility institution={institution} />}
      </div>
      <div className={styles["institutionRightArea"]} />
    </div>
  );
};

const InstitutionTabContent = ({ institution }: { institution: Promise<InstitutionDetail> }) => (
  <InstitutionTab institution={use(institution)} loading={false} />
);

const Title = ({ institution }: { institution: Promise<InstitutionDetail> }) => {
  const detail = use(institution);
  return (
    <>
      <Breadcrumbs
        items={[
          { label: SupportedMunicipalityMap[detail.municipality] ?? "" },
          {
            label: detail.building,
            href: ROUTES.building.replace(":id", detail.building_id),
          },
        ].filter((item) => item.label)}
      />
      <h2>
        {detail.institution}
        {detail.website_url && (
          <IconButton href={detail.website_url} target="_blank">
            <OpenInNewIcon />
          </IconButton>
        )}
      </h2>
    </>
  );
};

const RESERVATION_SKELETON_ROWS = Array.from({ length: 20 }, (_, i) => i);
const RESERVATION_SKELETON_CARDS = Array.from({ length: 6 }, (_, i) => i);
const RESERVATION_SKELETON_DIVISIONS = Array.from({ length: 3 }, (_, i) => i);

const headCell = (label: ReactNode, key: string | number) => (
  <TableCell className={styles["reservationTableHeadCell"]} key={key} size="small" variant="head">
    {label}
  </TableCell>
);

const ReservationLoading = () => {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <div className={styles["reservationContainer"]}>
        <div aria-label="読み込み中" className={styles["reservationCardList"]} role="progressbar">
          {RESERVATION_SKELETON_CARDS.map((card) => (
            <div className={styles["reservationCard"]} key={card}>
              <div className={styles["reservationCardDate"]}>
                <Skeleton variant="text" width="6em" />
              </div>
              <div className={styles["reservationCardDivisions"]}>
                {RESERVATION_SKELETON_DIVISIONS.map((division) => (
                  <div className={styles["reservationCardDivisionItem"]} key={division}>
                    <Skeleton variant="text" width="7em" />
                  </div>
                ))}
              </div>
              <div className={styles["reservationCardTimestamps"]}>
                <Skeleton variant="text" width="8em" />
                <Skeleton variant="text" width="8em" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={styles["reservationContainer"]}>
      <TableContainer aria-label="読み込み中" role="progressbar">
        <Table stickyHeader={true}>
          <TableHead>
            <TableRow>
              {headCell("日付", "date")}
              {RESERVATION_SKELETON_DIVISIONS.map((division) =>
                headCell(<Skeleton variant="text" width="4em" />, division)
              )}
              {headCell("取得日時", "fetched_at")}
              {headCell("更新日時", "updated_at")}
            </TableRow>
          </TableHead>
          <TableBody>
            {RESERVATION_SKELETON_ROWS.map((row) => (
              <TableRow key={row}>
                {Array.from({ length: RESERVATION_SKELETON_DIVISIONS.length + 3 }, (_, i) => (
                  // oxlint-disable-next-line react/no-array-index-key
                  <TableCell className={styles["reservationTableBodyCell"]} key={i} size="small">
                    <Skeleton variant="text" />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </div>
  );
};

const ReservationTabContent = ({
  id,
  institution,
}: {
  id: string;
  institution: Promise<InstitutionDetail>;
}) => {
  const detail = use(institution);
  return <ReservationTab id={id} institution={detail} />;
};

const ReservationTab = ({ id, institution }: { id: string; institution: InstitutionDetail }) => {
  const isMobile = useIsMobile();
  const today = useToday();
  const startDate = formatISO(today, { representation: "date" });

  const scrapeRunsPromise = useScrapeRuns();
  const fetchPage = useCallback(
    (cursor: string | null) => fetchInstitutionReservations(id, { startDate }, cursor),
    [id, startDate]
  );
  const {
    items: reservations,
    hasNextPage,
    fetchMore,
  } = usePages(`institution-reservations:${id}:${startDate}`, fetchPage);
  const scrapeRuns = use(scrapeRunsPromise);

  const { sentinelRef, sentinelIndex } = useInfiniteScroll(fetchMore, reservations.length);

  const fetchedAt = formatShortDatetime(
    findFetchedAt(scrapeRuns.items, institution.reservation_system)
  );

  return (
    <div className={styles["reservationContainer"]}>
      {!reservations.length || isReservationExcluded(institution.municipality) ? (
        <div className={styles["reservationNoData"]}>表示するデータが存在しません</div>
      ) : isMobile ? (
        <div className={styles["reservationCardList"]}>
          {reservations.map((row, index) => (
            <div
              className={styles["reservationCard"]}
              // oxlint-disable-next-line react/no-array-index-key
              key={index}
              ref={index === sentinelIndex ? sentinelRef : undefined}
            >
              <div className={styles["reservationCardDate"]}>{formatMonthDate(row.date)}</div>
              <div className={styles["reservationCardDivisions"]}>
                {sortByReservationDivision(row.reservation).map(([division, status], i) => (
                  <div
                    className={styles["reservationCardDivisionItem"]}
                    // oxlint-disable-next-line react/no-array-index-key
                    key={i}
                  >
                    <span>{getReservationDivisionLabel(institution, division)}</span>
                    <span>{getReservationStatusLabel(institution, status)}</span>
                  </div>
                ))}
              </div>
              <div className={styles["reservationCardTimestamps"]}>
                {fetchedAt && <span>取得 {fetchedAt}</span>}
                <span>更新 {formatShortDatetime(row.updated_at)}</span>
              </div>
            </div>
          ))}
          {hasNextPage && (
            <div className={styles["reservationCard"]}>
              <Skeleton />
              <Skeleton width="60%" />
            </div>
          )}
        </div>
      ) : (
        <TableContainer>
          <Table stickyHeader={true}>
            <TableHead>
              <TableRow>
                <TableCell
                  className={styles["reservationTableHeadCell"]}
                  size="small"
                  variant="head"
                >
                  日付
                </TableCell>
                {sortByReservationDivision(reservations[0]?.reservation ?? {}).map(([division]) => (
                  <TableCell
                    className={styles["reservationTableHeadCell"]}
                    key={division}
                    size="small"
                    variant="head"
                  >
                    {getReservationDivisionLabel(institution, division)}
                  </TableCell>
                ))}
                <TableCell
                  className={styles["reservationTableHeadCell"]}
                  size="small"
                  variant="head"
                >
                  取得日時
                </TableCell>
                <TableCell
                  className={styles["reservationTableHeadCell"]}
                  size="small"
                  variant="head"
                >
                  更新日時
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {reservations.map((row, index) => (
                <TableRow
                  hover={true}
                  // oxlint-disable-next-line react/no-array-index-key
                  key={index}
                  ref={index === sentinelIndex ? sentinelRef : undefined}
                >
                  <TableCell className={styles["reservationTableBodyCell"]} size="small">
                    {formatMonthDate(row.date)}
                  </TableCell>
                  {sortByReservationDivision(row.reservation).map(([, status], i) => (
                    <TableCell
                      className={styles["reservationTableBodyCell"]}
                      // oxlint-disable-next-line react/no-array-index-key
                      key={i}
                      size="small"
                    >
                      {getReservationStatusLabel(institution, status)}
                    </TableCell>
                  ))}
                  <TableCell className={styles["reservationTableBodyCell"]} size="small">
                    {fetchedAt}
                  </TableCell>
                  <TableCell className={styles["reservationTableBodyCell"]} size="small">
                    {formatShortDatetime(row.updated_at)}
                  </TableCell>
                </TableRow>
              ))}
              {hasNextPage && (
                <TableRow>
                  <TableCell size="small">
                    <Skeleton />
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </div>
  );
};

const DetailPage = () => {
  const { id } = useParams();
  if (!id || !isValidUuid(id)) {
    return <Redirect to={ROUTES.top} replace />;
  }
  return <DetailContent id={id} />;
};

const DetailContent = ({ id }: { id: string }) => {
  const institution = useCachedPromise(`institution:${id}`, () => fetchInstitutionDetail(id));

  return (
    <DetailPageLayout
      resetKey={id}
      title={<Title institution={institution} />}
      info={<InstitutionTabContent institution={institution} />}
      infoFallback={<InstitutionTab institution={undefined} loading={true} />}
      reservation={<ReservationTabContent id={id} institution={institution} />}
      reservationFallback={<ReservationLoading />}
    />
  );
};

export default DetailPage;
