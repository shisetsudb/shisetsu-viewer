import type { Hall, InstitutionsQueryParams, UsageFeeEntry } from "@shisetsu-viewer/shared";

import { formatPrice } from "./format";
import {
  getFeeDivisionLabel,
  getMunicipalitiesFromUrlParam,
  type LabelSource,
  SupportedMunicipalities,
  SupportedMunicipalityMap,
} from "./municipality";
import {
  BRASS,
  getAvailableInstrumentFromUrlParam,
  getInstitutionSizeFromUrlParam,
  PERCUSSION,
  STRINGS,
  toInstitutionSizeParam,
  WOODWIND,
} from "./search";

export const formatUsageFee = (
  source: LabelSource | undefined,
  usageFee: UsageFeeEntry[] | undefined
): string => {
  if (!source || !usageFee?.length) {
    return "";
  }
  return usageFee
    .map(
      ({ division, fee }) => `${getFeeDivisionLabel(source, division) ?? ""}: ${formatPrice(fee)}`
    )
    .join(" ");
};

export const formatStage = (hall: Hall): string => {
  const { stage_width: width, stage_depth: depth } = hall;
  if (width !== null && depth !== null) return `間口 ${width}m × 奥行 ${depth}m`;
  if (width !== null) return `間口 ${width}m`;
  if (depth !== null) return `奥行 ${depth}m`;
  return "";
};

export const formatInstitutionName = ({
  municipality,
  building,
  institution,
}: {
  municipality: string;
  building: string | null;
  institution: string | null;
}): string =>
  [SupportedMunicipalityMap[municipality], building, institution].filter(Boolean).join(" ");

type InstitutionSearchParams = {
  municipalities: ReturnType<typeof getMunicipalitiesFromUrlParam>;
  availableInstruments: ReturnType<typeof getAvailableInstrumentFromUrlParam>;
  institutionSizes: ReturnType<typeof getInstitutionSizeFromUrlParam>;
  minCapacity?: number | undefined;
  minSeats?: number | undefined;
};

export const toInstitutionSearchParams = (
  m: (string | null)[] | null | undefined,
  a: (string | null)[] | null | undefined,
  i: (string | null)[] | null | undefined,
  c?: number | null,
  s?: number | null
): InstitutionSearchParams => {
  return {
    municipalities: getMunicipalitiesFromUrlParam(m, SupportedMunicipalities),
    availableInstruments: getAvailableInstrumentFromUrlParam(a),
    institutionSizes: getInstitutionSizeFromUrlParam(i),
    minCapacity: c ?? undefined,
    minSeats: s ?? undefined,
  };
};

export const toInstitutionQueryParams = ({
  municipalities,
  availableInstruments,
  institutionSizes,
  minCapacity,
  minSeats,
}: InstitutionSearchParams): InstitutionsQueryParams => {
  return {
    limit: 100,
    municipality: municipalities,
    isAvailableStrings: availableInstruments.includes(STRINGS) ? true : undefined,
    isAvailableWoodwind: availableInstruments.includes(WOODWIND) ? true : undefined,
    isAvailableBrass: availableInstruments.includes(BRASS) ? true : undefined,
    isAvailablePercussion: availableInstruments.includes(PERCUSSION) ? true : undefined,
    institutionSizes: toInstitutionSizeParam(institutionSizes),
    minCapacity,
    minSeats,
  };
};
