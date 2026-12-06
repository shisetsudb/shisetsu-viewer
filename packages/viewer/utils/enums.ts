import { AvailabilityDivision, EquipmentDivision, InstitutionSize } from "../constants/enums";

// DTO の列は string 型で届くので、定義にない値でも引けるようにする。
const labelMap = <K extends string>(
  labels: Record<K, string>
): Record<K, string> & Partial<Record<string, string>> => labels;

export const AvailabilityDivisionMap = labelMap({
  [AvailabilityDivision.AVAILABLE]: "利用可",
  [AvailabilityDivision.UNAVAILABLE]: "利用不可",
  [AvailabilityDivision.UNKNOWN]: "不明",
});

export const EquipmentDivisionMap = labelMap({
  [EquipmentDivision.EQUIPPED]: "あり",
  [EquipmentDivision.UNEQUIPPED]: "なし",
  [EquipmentDivision.UNKNOWN]: "不明",
});

export const InstitutionSizeMap = labelMap({
  [InstitutionSize.LARGE]: "大（100㎡~）",
  [InstitutionSize.MEDIUM]: "中（50㎡~100㎡）",
  [InstitutionSize.SMALL]: "小（~50㎡）",
  [InstitutionSize.UNKNOWN]: "不明",
});
