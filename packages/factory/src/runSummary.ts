import type {
  FailureRecordLite,
  JobInfo,
  MunicipalityStatus,
  MunicipalitySummary,
  RecordClassification,
  RunSummary,
  ScrapePhase,
  SkipRecordLite,
} from "./types.ts";

// scraper.yml のジョブ名。prepare_retry も同じ形を前提にしている。
const JOB_RE = /^(Scrape|Retry Scrape|Second Retry Scrape) (\S+) \((\d+\/\d+)\)$/;
const PHASES: readonly ScrapePhase[] = ["scrape", "retry", "retry2"];
const PHASE_BY_JOB: Readonly<Record<string, ScrapePhase>> = {
  Scrape: "scrape",
  "Retry Scrape": "retry",
  "Second Retry Scrape": "retry2",
};

const CLASSIFICATIONS: readonly RecordClassification[] = [
  "transient",
  "structural",
  "unknown",
  "infra",
];

const parsePhase = (value: unknown): ScrapePhase =>
  PHASES.find((phase) => phase === value) ?? "scrape";

export function parseFailureRecord(value: unknown): FailureRecordLite | null {
  if (typeof value !== "object" || value === null) return null;
  const { municipality, facility, classification, phase, shard } = value as Record<string, unknown>;
  if (typeof municipality !== "string" || typeof facility !== "string") return null;
  if (!CLASSIFICATIONS.includes(classification as RecordClassification)) return null;
  return {
    municipality,
    facility,
    classification: classification as RecordClassification,
    phase: parsePhase(phase),
    shard: typeof shard === "string" ? shard : null,
  };
}

export function parseSkipRecord(value: unknown): SkipRecordLite | null {
  if (typeof value !== "object" || value === null) return null;
  const { municipality, facility, phase, shard } = value as Record<string, unknown>;
  if (typeof municipality !== "string" || typeof facility !== "string") return null;
  return {
    municipality,
    facility,
    phase: parsePhase(phase),
    shard: typeof shard === "string" ? shard : null,
  };
}

function statusFromRecords(records: readonly FailureRecordLite[]): MunicipalityStatus {
  if (records.some((r) => r.classification === "infra")) return "infra";
  if (records.some((r) => r.classification === "structural")) return "structural";
  // レコードの無い失敗（ジョブのタイムアウトやクラッシュ）は原因不明として扱い、ok にしない。
  if (records.length === 0 || records.some((r) => r.classification === "unknown")) {
    return "unknown";
  }
  return "transient";
}

const phasesAfter = (phase: ScrapePhase) => PHASES.slice(PHASES.indexOf(phase) + 1);

/** 途中で落ちても、やり直しのどれかで成功したシャードは成功とみなす */
export function buildRunSummary(
  meta: { runId: number; runUrl: string; createdAt: string },
  jobs: readonly JobInfo[],
  records: readonly FailureRecordLite[],
  skips: readonly SkipRecordLite[] = []
): RunSummary {
  const shards = new Map<
    string,
    { municipality: string; shard: string; conclusions: Map<ScrapePhase, string | null> }
  >();
  for (const job of jobs) {
    const [, name = "", municipality = "", shard = ""] = JOB_RE.exec(job.name) ?? [];
    const phase = PHASE_BY_JOB[name];
    if (!phase) continue;
    const key = `${municipality}#${shard}`;
    const entry = shards.get(key) ?? { municipality, shard, conclusions: new Map() };
    entry.conclusions.set(phase, job.conclusion);
    shards.set(key, entry);
  }

  const municipalities = new Set<string>();
  const failed = new Set<string>();
  for (const { municipality, conclusions } of shards.values()) {
    municipalities.add(municipality);
    const results = [...conclusions.values()];
    if (conclusions.get("scrape") === "skipped" || results.includes("success")) continue;
    failed.add(municipality);
  }

  const conclusionsOf = (r: FailureRecordLite | SkipRecordLite) =>
    shards.get(`${r.municipality}#${r.shard}`)?.conclusions;
  // やり直しはシャードを丸ごと取り直すので、あとの回で成功したシャードのスキップはもう古い
  const liveSkips = skips.filter(
    (r) => !phasesAfter(r.phase).some((p) => conclusionsOf(r)?.get(p) === "success")
  );
  // conclusion の値では判定しない。終わった直後のジョブは null で返ることがある
  const lastRecords = records.filter(
    (r) => !phasesAfter(r.phase).some((p) => conclusionsOf(r)?.has(p))
  );
  // 2 回目のある自治体に限る。ほかの自治体まで数えると、記録の無いシャードが 1 つ混ざるだけで transient が unknown に変わる
  for (const { municipality, shard, conclusions } of shards.values()) {
    if (!conclusions.has("retry2") || [...conclusions.values()].includes("success")) continue;
    if (lastRecords.some((r) => r.municipality === municipality && r.shard === shard)) continue;
    lastRecords.push({
      municipality,
      facility: `(記録なし ${shard})`,
      classification: "unknown",
      phase: "retry2",
      shard,
    });
  }

  const summaries = [...municipalities].sort().map((municipality): MunicipalitySummary => {
    if (!failed.has(municipality)) {
      // 窓に当たったシャードもジョブは成功するので、ok と区別しないとデータが古いまま気づけない
      const skipped = [
        ...new Set(liveSkips.filter((r) => r.municipality === municipality).map((r) => r.facility)),
      ].sort();
      if (skipped.length > 0) {
        return { municipality, status: "maintenance", failedFacilities: skipped };
      }
      return { municipality, status: "ok", failedFacilities: [] };
    }
    const own = lastRecords.filter((r) => r.municipality === municipality);
    return {
      municipality,
      status: statusFromRecords(own),
      failedFacilities: [...new Set(own.map((r) => r.facility))].sort(),
    };
  });
  return { ...meta, municipalities: summaries };
}
