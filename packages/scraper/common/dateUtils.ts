const ERA_OFFSETS = [
  ["昭和", 1925],
  ["平成", 1988],
  ["令和", 2018],
] as const;

export function toISODateString(dateString: string): string {
  const [year, month, day] = dateString
    .split(/年|月|日/)
    .flatMap((part) => part.match(/[\d元]+/)?.[0] ?? []);
  if (year === undefined || month === undefined || day === undefined) {
    throw new Error(`日付を解釈できません: "${dateString}"`);
  }

  const eraOffset = ERA_OFFSETS.find(([era]) => dateString.includes(era))?.[1];
  const seireki =
    eraOffset === undefined ? Number(year) : eraOffset + (year === "元" ? 1 : Number(year));

  return `${seireki}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}
