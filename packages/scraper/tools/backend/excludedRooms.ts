import fs from "node:fs/promises";

const DEFAULT_DIR = new URL("../../data/excluded-rooms/", import.meta.url);

export async function loadExcludedRooms(
  target: string,
  dir: URL = DEFAULT_DIR
): Promise<ReadonlySet<string>> {
  let contents: string;
  try {
    contents = await fs.readFile(new URL(`${target}.json`, dir), "utf-8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Set();
    throw error;
  }
  const keys: unknown = JSON.parse(contents);
  if (!Array.isArray(keys) || !keys.every((k) => typeof k === "string")) {
    throw new Error(`excluded-rooms/${target}.json は施設キーの配列にしてください`);
  }
  return new Set(keys);
}

export function unjudgedKeys(
  unmatchedKeys: readonly string[],
  excluded: ReadonlySet<string>
): string[] {
  return unmatchedKeys.filter((key) => !excluded.has(key));
}
