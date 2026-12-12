import {
  MUNICIPALITIES,
  type Holiday,
  type ReservationSearchQueryParams,
} from "@shisetsu-viewer/shared";
import { addMonths, endOfMonth, isSameDay, parseISO } from "date-fns";
import {
  Suspense,
  use,
  useCallback,
  useDeferredValue,
  useMemo,
  useState,
  type ChangeEvent,
  type ComponentProps,
} from "react";
import { useLocation, useSearch } from "wouter";

import { searchReservations } from "../api/endpoints";
import { Checkbox } from "../components/Checkbox";
import { CheckboxGroup } from "../components/CheckboxGroup";
import { RESERVATION_SEARCH_COLUMNS } from "../components/columns";
import { type RowParams } from "../components/DataTable";
import { DateRangePicker, type DateRangeValue } from "../components/DateRangePicker";
import { Input } from "../components/Input";
import { MultiSelect } from "../components/MultiSelect";
import { SearchPageLayout, SearchResults } from "../components/SearchPageLayout";
import { ROUTES } from "../constants/routes";
import { useHolidays } from "../hooks/useHolidays";
import { usePages } from "../hooks/usePages";
import { ArrayParam, PositiveIntParam, DateParam, useQueryParams } from "../hooks/useQueryParams";
import { useScrapeRuns } from "../hooks/useScrapeRuns";
import { useToday } from "../hooks/useToday";
import { formatDate } from "../utils/format";
import {
  isSupportedMunicipality,
  SupportedMunicipalityMap,
  toMunicipalityUrlParam,
  RESERVATION_MUNICIPALITIES,
} from "../utils/municipality";
import {
  RESERVATION_SEARCH_FILTER_MAP,
  toReservationSearchParams,
  toReservationSearchQueryParams,
  withFetchedAt,
  type ReservationSearchRow,
} from "../utils/reservation";
import {
  AVAILABLE_INSTRUMENT_MAP,
  INSTITUTION_SIZE_MAP,
  buildFilterChips,
  buildHeadcountChips,
  parsePositiveInt,
  toggleArrayParam,
} from "../utils/search";

const MUNICIPALITY_OPTIONS = RESERVATION_MUNICIPALITIES.map((k) => ({
  value: k,
  label: MUNICIPALITIES[k].label,
}));

type DateRangePickerProps = Omit<ComponentProps<typeof DateRangePicker>, "holidays">;

const HolidayDateRangePicker = ({
  holidaysPromise,
  ...props
}: DateRangePickerProps & { holidaysPromise: Promise<{ items: Holiday[] }> }) => {
  const { items } = use(holidaysPromise);
  const holidays = useMemo(() => items.map((h) => parseISO(h.date)), [items]);
  return <DateRangePicker {...props} holidays={holidays} />;
};

const ReservationResults = ({
  params,
  onRowClick,
}: {
  params: ReservationSearchQueryParams;
  onRowClick: (params: RowParams<ReservationSearchRow>) => void;
}) => {
  // usePages の中で use() する前に作っておかないと、予約の取得を待ってから取得日時を取りに行く。
  const scrapeRunsPromise = useScrapeRuns();
  const fetchPage = useCallback(
    (cursor: string | null) => searchReservations(params, cursor),
    [params]
  );
  const { items, hasNextPage, fetchMore } = usePages(
    `reservations:${JSON.stringify(params)}`,
    fetchPage
  );
  const scrapeRuns = use(scrapeRunsPromise);

  const rows = useMemo(
    () => withFetchedAt(items, scrapeRuns.items, (hit) => hit.institution.reservation_system),
    [items, scrapeRuns]
  );

  return (
    <SearchResults
      columns={RESERVATION_SEARCH_COLUMNS}
      fetchMore={fetchMore}
      hasNextPage={hasNextPage}
      onRowClick={onRowClick}
      rows={rows}
    />
  );
};

const ReservationPage = () => {
  const [pathname, setLocation] = useLocation();
  const search = useSearch();

  const minDate = useToday();
  const [maxDate] = useState(() => endOfMonth(addMonths(minDate, 6)));
  const holidaysPromise = useHolidays(minDate, maxDate);

  const [values, setQueryParams] = useQueryParams(
    {
      m: ArrayParam,
      df: DateParam,
      dt: DateParam,
      f: ArrayParam,
      a: ArrayParam,
      i: ArrayParam,
      c: PositiveIntParam,
      s: PositiveIntParam,
    },
    setLocation,
    search,
    pathname
  );

  const reservationSearchParams = useMemo(
    () =>
      toReservationSearchParams(
        values.m,
        values.df,
        values.dt,
        values.f,
        values.a,
        values.i,
        minDate,
        maxDate,
        values.c,
        values.s
      ),
    [values, minDate, maxDate]
  );

  const queryParams = useMemo(
    () => toReservationSearchQueryParams(reservationSearchParams),
    [reservationSearchParams]
  );

  // values は毎 render 新しいオブジェクトになるので、文字列にしてから deferred にする。
  const queryKey = JSON.stringify(queryParams);
  const deferredQueryKey = useDeferredValue(queryKey);
  const deferredQueryParams = useMemo(
    () => JSON.parse(deferredQueryKey) as ReservationSearchQueryParams,
    [deferredQueryKey]
  );

  const handleRowClick = useCallback(
    (params: RowParams<ReservationSearchRow>) => {
      if (params.row.institution.id) {
        setLocation(ROUTES.detail.replace(":id", params.row.institution.id));
      }
    },
    [setLocation]
  );

  const {
    municipalities,
    startDate,
    endDate,
    filter,
    availableInstruments,
    institutionSizes,
    minCapacity,
    minSeats,
  } = reservationSearchParams;

  const handleMunicipalitiesChange = useCallback(
    (next: string[]): void => {
      setQueryParams({
        m: toMunicipalityUrlParam(next.filter(isSupportedMunicipality), RESERVATION_MUNICIPALITIES),
      });
    },
    [setQueryParams]
  );

  const handleDateRangeChange = useCallback(
    ({ from, to }: DateRangeValue): void => {
      setQueryParams({ df: from, dt: to });
    },
    [setQueryParams]
  );

  const datePickerProps: DateRangePickerProps = {
    label: "期間指定",
    maxDate,
    minDate,
    onChange: handleDateRangeChange,
    value: { from: startDate, to: endDate },
  };

  const handleFilterChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>): void => {
      const { value, checked } = event.target;
      setQueryParams({ f: toggleArrayParam(filter, value, checked) });
    },
    [setQueryParams, filter]
  );

  const handleAvailableInstrumentsChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>): void => {
      const { value, checked } = event.target;
      setQueryParams({ a: toggleArrayParam(availableInstruments, value, checked) });
    },
    [setQueryParams, availableInstruments]
  );

  const handleInstitutionSizesChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>): void => {
      const { value, checked } = event.target;
      setQueryParams({ i: toggleArrayParam(institutionSizes, value, checked) });
    },
    [setQueryParams, institutionSizes]
  );

  const handleMinCapacityChange = useCallback(
    (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>): void => {
      setQueryParams({ c: parsePositiveInt(event.target.value) });
    },
    [setQueryParams]
  );

  const handleMinSeatsChange = useCallback(
    (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>): void => {
      setQueryParams({ s: parsePositiveInt(event.target.value) });
    },
    [setQueryParams]
  );

  const chips = [
    ...(municipalities.length === RESERVATION_MUNICIPALITIES.length
      ? []
      : buildFilterChips(SupportedMunicipalityMap, municipalities, (next) =>
          setQueryParams({
            m: next.length > 0 ? toMunicipalityUrlParam(next, RESERVATION_MUNICIPALITIES) : null,
          })
        )),
    {
      label: isSameDay(startDate, endDate)
        ? formatDate(startDate)
        : `${formatDate(startDate)} 〜 ${formatDate(endDate)}`,
    },
    ...buildFilterChips(RESERVATION_SEARCH_FILTER_MAP, filter, (next) =>
      setQueryParams({ f: next })
    ),
    ...buildFilterChips(AVAILABLE_INSTRUMENT_MAP, availableInstruments, (next) =>
      setQueryParams({ a: next })
    ),
    ...buildFilterChips(INSTITUTION_SIZE_MAP, institutionSizes, (next) =>
      setQueryParams({ i: next })
    ),
    ...buildHeadcountChips(minCapacity, minSeats, setQueryParams),
  ];

  return (
    <SearchPageLayout
      chips={chips}
      columns={RESERVATION_SEARCH_COLUMNS}
      controls={
        <>
          <MultiSelect
            label="地区"
            onChange={handleMunicipalitiesChange}
            options={MUNICIPALITY_OPTIONS}
            allLabel="すべて"
            emptyLabel="選択なし"
            size="medium"
            values={municipalities}
          />
          <Suspense fallback={<DateRangePicker {...datePickerProps} holidays={[]} />}>
            <HolidayDateRangePicker {...datePickerProps} holidaysPromise={holidaysPromise} />
          </Suspense>
          <CheckboxGroup label="絞り込み" onChange={handleFilterChange} values={filter}>
            {Object.entries(RESERVATION_SEARCH_FILTER_MAP).map(([value, label]) => (
              <Checkbox key={value} label={label} value={value} />
            ))}
          </CheckboxGroup>
          <CheckboxGroup
            label="利用可能楽器"
            onChange={handleAvailableInstrumentsChange}
            values={availableInstruments}
          >
            {Object.entries(AVAILABLE_INSTRUMENT_MAP).map(([value, label]) => (
              <Checkbox key={value} label={label} value={value} />
            ))}
          </CheckboxGroup>
          <CheckboxGroup
            label="施設サイズ"
            onChange={handleInstitutionSizesChange}
            values={institutionSizes}
          >
            {Object.entries(INSTITUTION_SIZE_MAP).map(([value, label]) => (
              <Checkbox key={value} label={label} value={value} />
            ))}
          </CheckboxGroup>
          <Input
            inputMode="numeric"
            label="定員（人以上）"
            min={1}
            onChange={handleMinCapacityChange}
            size="small"
            type="number"
            value={minCapacity}
          />
          <Input
            inputMode="numeric"
            label="客席数（席以上）"
            min={1}
            onChange={handleMinSeatsChange}
            size="small"
            type="number"
            value={minSeats}
          />
        </>
      }
      pending={queryKey !== deferredQueryKey}
      resetKey={deferredQueryKey}
    >
      <ReservationResults
        key={deferredQueryKey}
        onRowClick={handleRowClick}
        params={deferredQueryParams}
      />
    </SearchPageLayout>
  );
};

export default ReservationPage;
