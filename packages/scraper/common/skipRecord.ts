import fs from "node:fs/promises";
import path from "node:path";

import { recordSlug } from "./captureFailure.ts";
import { runAttempt } from "./runAttempt.ts";

interface SkipRecord {
  readonly municipality: string;
  readonly facility: string;
  readonly reason: string;
  readonly phase: string | null;
  readonly shard: string | null;
  readonly capturedAt: string;
}

// スキップを伝えるための記録なので、IO の失敗でテストを落とさない
export async function writeSkipRecord(input: {
  municipality: string;
  facility: string;
  context: Record<string, unknown>;
  reason: string;
  baseDir?: string;
  env?: NodeJS.ProcessEnv;
  now?: () => Date;
}): Promise<void> {
  const record: SkipRecord = {
    municipality: input.municipality,
    facility: input.facility,
    reason: input.reason,
    ...runAttempt(input.env),
    capturedAt: (input.now ?? (() => new Date()))().toISOString(),
  };
  try {
    const dir = path.join(input.baseDir ?? "test-results", input.municipality, "_skips");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(
      path.join(dir, `${recordSlug(input.facility, input.context)}.json`),
      JSON.stringify(record, null, 2)
    );
  } catch {}
}
