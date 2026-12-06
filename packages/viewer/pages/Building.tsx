import {
  getReservationSystem,
  type BuildingDetail,
  type InstitutionSummary,
} from "@shisetsu-viewer/shared";
import { addMonths, endOfMonth, formatISO } from "date-fns";
import { use, useCallback, useMemo } from "react";
import { Redirect, useLocation, useParams } from "wouter";

import { fetchBuildingDetail, searchReservations } from "../api/endpoints";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { BUILDING_RESERVATION_COLUMNS, ROOM_COLUMNS } from "../components/columns";
import { DataTableSkeleton, type RowParams } from "../components/DataTable";
import { DetailPageLayout } from "../components/DetailPageLayout";
import { IconButton } from "../components/IconButton";
import { OpenInNewIcon } from "../components/icons";
import { Input } from "../components/Input";
import { SearchResults } from "../components/SearchPageLayout";
import { ROUTES } from "../constants/routes";
import { useCachedPromise } from "../hooks/useCachedPromise";
import { usePages } from "../hooks/usePages";
import { useScrapeRuns } from "../hooks/useScrapeRuns";
import { useToday } from "../hooks/useToday";
import { isValidUuid } from "../utils/id";
import { isReservationExcluded, SupportedMunicipalityMap } from "../utils/municipality";
import { withFetchedAt, type ReservationSearchRow } from "../utils/reservation";

import styles from "./Building.module.css";

const Title = ({ building }: { building: Promise<BuildingDetail> }) => {
  const detail = use(building);
  const system = detail.reservation_system
    ? getReservationSystem(detail.reservation_system)
    : undefined;
  const municipality = SupportedMunicipalityMap[detail.municipality];
  return (
    <>
      <Breadcrumbs items={municipality ? [{ label: municipality }] : []} />
      <h2>
        {detail.name}
        {system?.url && (
          <IconButton aria-label={system.label} href={system.url} target="_blank">
            <OpenInNewIcon />
          </IconButton>
        )}
      </h2>
    </>
  );
};

const InfoFields = ({ building }: { building: BuildingDetail | undefined }) => {
  const loading = !building;
  const system = building?.reservation_system
    ? getReservationSystem(building.reservation_system)
    : undefined;
  return (
    <div className={styles["infoRow"]}>
      <Input
        label="住所"
        loading={loading}
        readOnly={true}
        size="medium"
        value={building?.address}
      />
      <Input
        label="予約システム"
        loading={loading}
        readOnly={true}
        size="large"
        value={system?.label}
      />
    </div>
  );
};

const InfoTabContent = ({ building }: { building: Promise<BuildingDetail> }) => {
  const detail = use(building);
  const [, setLocation] = useLocation();
  const handleRowClick = useCallback(
    (params: RowParams<InstitutionSummary>) =>
      setLocation(ROUTES.detail.replace(":id", params.row.id)),
    [setLocation]
  );
  return (
    <div className={styles["infoContainer"]}>
      <InfoFields building={detail} />
      <SearchResults
        columns={ROOM_COLUMNS}
        onRowClick={handleRowClick}
        rows={detail.institutions}
      />
    </div>
  );
};

const InfoLoading = () => (
  <div className={styles["infoContainer"]}>
    <InfoFields building={undefined} />
    <DataTableSkeleton columns={ROOM_COLUMNS} />
  </div>
);

const ReservationTabContent = ({
  id,
  building,
}: {
  id: string;
  building: Promise<BuildingDetail>;
}) => {
  const detail = use(building);
  const today = useToday();
  const startDate = formatISO(today, { representation: "date" });
  const endDate = formatISO(endOfMonth(addMonths(today, 6)), { representation: "date" });

  const scrapeRunsPromise = useScrapeRuns();
  const fetchPage = useCallback(
    (cursor: string | null) => searchReservations({ buildingId: id, startDate, endDate }, cursor),
    [id, startDate, endDate]
  );
  const { items, hasNextPage, fetchMore } = usePages(
    `building-reservations:${id}:${startDate}`,
    fetchPage
  );
  const scrapeRuns = use(scrapeRunsPromise);

  const rows = useMemo(
    () => withFetchedAt(items, scrapeRuns.items, () => detail.reservation_system),
    [items, scrapeRuns, detail.reservation_system]
  );

  const [, setLocation] = useLocation();
  const handleRowClick = useCallback(
    (params: RowParams<ReservationSearchRow>) =>
      setLocation(ROUTES.detail.replace(":id", params.row.institution.id)),
    [setLocation]
  );

  return (
    <div className={styles["reservationContainer"]}>
      <SearchResults
        columns={BUILDING_RESERVATION_COLUMNS}
        fetchMore={fetchMore}
        hasNextPage={hasNextPage}
        onRowClick={handleRowClick}
        rows={isReservationExcluded(detail.municipality) ? [] : rows}
      />
    </div>
  );
};

const BuildingPage = () => {
  const { id } = useParams();
  if (!id || !isValidUuid(id)) {
    return <Redirect to={ROUTES.top} replace />;
  }
  return <BuildingContent id={id} />;
};

const BuildingContent = ({ id }: { id: string }) => {
  const building = useCachedPromise(`building:${id}`, () => fetchBuildingDetail(id));

  return (
    <DetailPageLayout
      resetKey={id}
      title={<Title building={building} />}
      info={<InfoTabContent building={building} />}
      infoFallback={<InfoLoading />}
      reservation={<ReservationTabContent building={building} id={id} />}
      reservationFallback={
        <div className={styles["reservationContainer"]}>
          <DataTableSkeleton columns={BUILDING_RESERVATION_COLUMNS} />
        </div>
      }
    />
  );
};

export default BuildingPage;
