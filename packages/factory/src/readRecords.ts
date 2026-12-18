import fs from "node:fs";
import path from "node:path";

// download-artifact は artifact が 1 つだと名前のディレクトリを作らずに展開するので、
// ディレクトリ構造には意味を持たせず、配下の .json をすべて読む
export function readRecords<R>(dir: string, parse: (value: unknown) => R | null): R[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) return readRecords(p, parse);
    if (!entry.name.endsWith(".json")) return [];
    try {
      const record = parse(JSON.parse(fs.readFileSync(p, "utf8")));
      return record === null ? [] : [record];
    } catch {
      return [];
    }
  });
}
