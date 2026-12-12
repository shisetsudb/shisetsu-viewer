import {
  MUNICIPALITIES,
  type InstitutionsQueryParams,
  type InstitutionSummary,
} from "@shisetsu-viewer/shared";
import { useCallback, useDeferredValue, useMemo, type ChangeEvent } from "react";
import { useLocation, useSearch } from "wouter";

import { fetchInstitutions } from "../api/endpoints";
import { Checkbox } from "../components/Checkbox";
import { CheckboxGroup } from "../components/CheckboxGroup";
import { INSTITUTION_COLUMNS } from "../components/columns";
import { type RowParams } from "../components/DataTable";
import { Input } from "../components/Input";
import { MultiSelect } from "../components/MultiSelect";
import { SearchPageLayout, SearchResults } from "../components/SearchPageLayout";
import { ROUTES } from "../constants/routes";
import { usePages } from "../hooks/usePages";
import { ArrayParam, PositiveIntParam, useQueryParams } from "../hooks/useQueryParams";
import { toInstitutionQueryParams, toInstitutionSearchParams } from "../utils/institution";
import {
  isSupportedMunicipality,
  SupportedMunicipalities,
  SupportedMunicipalityMap,
  toMunicipalityUrlParam,
} from "../utils/municipality";
import {
  AVAILABLE_INSTRUMENT_MAP,
  INSTITUTION_SIZE_MAP,
  buildFilterChips,
  buildHeadcountChips,
  parsePositiveInt,
  toggleArrayParam,
} from "../utils/search";

const MUNICIPALITY_OPTIONS = SupportedMunicipalities.map((k) => ({
  value: k,
  label: MUNICIPALITIES[k].label,
}));

const InstitutionResults = ({
  params,
  onRowClick,
}: {
  params: InstitutionsQueryParams;
  onRowClick: (params: RowParams<InstitutionSummary>) => void;
}) => {
  const fetchPage = useCallback(
    (cursor: string | null) => fetchInstitutions(params, cursor),
    [params]
  );
  const { items, hasNextPage, fetchMore } = usePages(
    `institutions:${JSON.stringify(params)}`,
    fetchPage
  );

  return (
    <SearchResults
      columns={INSTITUTION_COLUMNS}
      fetchMore={fetchMore}
      hasNextPage={hasNextPage}
      onRowClick={onRowClick}
      rows={items}
    />
  );
};

const InstitutionPage = () => {
  const [pathname, setLocation] = useLocation();
  const search = useSearch();

  const [values, setQueryParams] = useQueryParams(
    {
      m: ArrayParam,
      a: ArrayParam,
      i: ArrayParam,
      c: PositiveIntParam,
      s: PositiveIntParam,
    },
    setLocation,
    search,
    pathname
  );

  const institutionSearchParams = useMemo(
    () => toInstitutionSearchParams(values.m, values.a, values.i, values.c, values.s),
    [values]
  );

  const queryParams = useMemo(
    () => toInstitutionQueryParams(institutionSearchParams),
    [institutionSearchParams]
  );

  // values は毎 render 新しいオブジェクトになるので、文字列にしてから deferred にする。
  const queryKey = JSON.stringify(queryParams);
  const deferredQueryKey = useDeferredValue(queryKey);
  const deferredQueryParams = useMemo(
    () => JSON.parse(deferredQueryKey) as InstitutionsQueryParams,
    [deferredQueryKey]
  );

  const handleRowClick = useCallback(
    (params: RowParams<InstitutionSummary>) => {
      if (params.row.id) {
        setLocation(ROUTES.detail.replace(":id", params.row.id));
      }
    },
    [setLocation]
  );

  const { municipalities, availableInstruments, institutionSizes, minCapacity, minSeats } =
    institutionSearchParams;

  const handleMunicipalitiesChange = useCallback(
    (next: string[]): void => {
      setQueryParams({
        m: toMunicipalityUrlParam(next.filter(isSupportedMunicipality), SupportedMunicipalities),
      });
    },
    [setQueryParams]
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
    ...(municipalities.length === SupportedMunicipalities.length
      ? []
      : buildFilterChips(SupportedMunicipalityMap, municipalities, (next) =>
          setQueryParams({
            m: next.length > 0 ? toMunicipalityUrlParam(next, SupportedMunicipalities) : null,
          })
        )),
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
      columns={INSTITUTION_COLUMNS}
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
      <InstitutionResults
        key={deferredQueryKey}
        onRowClick={handleRowClick}
        params={deferredQueryParams}
      />
    </SearchPageLayout>
  );
};

export default InstitutionPage;
