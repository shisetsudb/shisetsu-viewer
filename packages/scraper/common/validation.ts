import type { TransformOutput } from "./types.ts";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function findMissingRooms(output: TransformOutput, expected: readonly string[]): string[] {
  const present = new Set(output.map((item) => item.room_name));
  return expected.filter((name) => !present.has(name));
}

export function validateTransformOutput(output: TransformOutput): string[] {
  const errors: string[] = [];
  for (const item of output) {
    if (!item.room_name) {
      errors.push(`Empty room_name for date ${item.date}`);
    }
    if (!ISO_DATE_RE.test(item.date)) {
      errors.push(`Invalid date format: "${item.date}" for room ${item.room_name}`);
    }
    if (Object.keys(item.reservation).length === 0) {
      errors.push(`Empty reservation for ${item.room_name} on ${item.date}`);
    }
  }
  return errors;
}
